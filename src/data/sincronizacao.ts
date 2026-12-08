// Estado do app e sincronização offline.
//
// Como funciona:
// 1. Tudo que a pessoa pode ver fica salvo no aparelho (IndexedDB).
// 2. Cada alteração vira uma operação na fila e já aparece na tela.
// 3. Com internet, a fila é enviada em ordem e os dados são baixados de novo.
//    Os ids são gerados no aparelho, então reenviar nunca duplica registros.
// 4. Mudanças de etapa e follow-ups são registros novos: se duas pessoas
//    mexerem no mesmo item sem internet, as duas ficam no histórico.
import { useSyncExternalStore } from 'react';
import { dadosVazios, type Dados, type Perfil, type Visita } from '../domain/tipos';
import { armazem } from './armazem';
import { criarBackend, ErroEnvio, type Backend, type Sessao } from './backend';
import { aplicar, descreverOp, type Op, type OpNaFila } from './ops';

export interface Falha { descricao: string; motivo: string; em: number }

export interface Estado {
  carregado: boolean;
  sessao: Sessao | null;
  perfil: Perfil | null;
  dados: Dados;
  fila: OpNaFila[];
  falhas: Falha[];
  online: boolean;
  sincronizando: boolean;
  ultimaSinc: number | null;
  erroSinc: string | null;
  recuperacao: Recuperacao;
}

/** Recuperação de senha: 'nova-senha' mostra a tela de criar senha; 'link-invalido' avisa no login. */
export type Recuperacao = null | 'nova-senha' | 'link-invalido';

// Lido antes do Supabase limpar o endereço depois de abrir o link do e-mail.
const urlInicial = typeof location === 'undefined' ? null : { caminho: location.pathname, hash: location.hash, busca: location.search };

export const uid = () => crypto.randomUUID();

class Sincronizador {
  backend: Backend = criarBackend();
  private base: Dados = dadosVazios();
  private ouvintes = new Set<() => void>();
  private desligarTempoReal: (() => void) | null = null;
  private agendado: ReturnType<typeof setTimeout> | null = null;
  estado: Estado = {
    carregado: false, sessao: null, perfil: null, dados: dadosVazios(), fila: [], falhas: [],
    online: typeof navigator === 'undefined' ? true : navigator.onLine, sincronizando: false, ultimaSinc: null, erroSinc: null, recuperacao: null,
  };

  assinar = (cb: () => void) => { this.ouvintes.add(cb); return () => { this.ouvintes.delete(cb); }; };
  ler = () => this.estado;
  private mudar(p: Partial<Estado>) { this.estado = { ...this.estado, ...p }; this.ouvintes.forEach(cb => cb()); }

  async iniciar() {
    window.addEventListener('online', () => { this.mudar({ online: true }); void this.sincronizar(); });
    window.addEventListener('offline', () => this.mudar({ online: false }));
    setInterval(() => { if (navigator.onLine && this.estado.sessao) void this.sincronizar(); }, 60_000);
    const veioDoLink = urlInicial?.caminho === '/nova-senha' || /type=recovery/.test(urlInicial?.hash ?? '');
    const linkComErro = /error_code=|error=/.test((urlInicial?.hash ?? '') + (urlInicial?.busca ?? ''));
    this.backend.aoRecuperarSenha(() => this.mudar({ recuperacao: 'nova-senha' }));
    this.backend.aoMudarSessao(s => {
      if (s?.userId !== this.estado.sessao?.userId) void this.trocarSessao(s);
    });
    const sessao = await this.backend.sessao();
    if (veioDoLink) this.mudar({ recuperacao: linkComErro || !sessao ? 'link-invalido' : 'nova-senha' });
    await this.trocarSessao(sessao);
  }

  /** Grava a senha nova e segue direto para o app. */
  async definirNovaSenha(senha: string) {
    await this.backend.definirNovaSenha(senha);
    this.encerrarRecuperacao();
  }

  encerrarRecuperacao() {
    if (location.pathname === '/nova-senha' || location.hash) history.replaceState(null, '', '/');
    this.mudar({ recuperacao: null });
  }

  private chaves(userId: string) { return { snap: `snap:${userId}`, fila: `fila:${userId}`, falhas: `falhas:${userId}` }; }

  private async trocarSessao(sessao: Sessao | null) {
    this.desligarTempoReal?.(); this.desligarTempoReal = null;
    if (!sessao) {
      this.base = dadosVazios();
      return this.mudar({ carregado: true, sessao: null, perfil: null, dados: dadosVazios(), fila: [], falhas: [], ultimaSinc: null, erroSinc: null });
    }
    const k = this.chaves(sessao.userId);
    const snap = await armazem.ler<{ base: Dados; ultimaSinc: number }>(k.snap);
    const fila = (await armazem.ler<OpNaFila[]>(k.fila)) ?? [];
    const falhas = (await armazem.ler<Falha[]>(k.falhas)) ?? [];
    // snapshot de versão anterior pode não ter listas novas (ex.: ocorrencias)
    this.base = { ...dadosVazios(), ...snap?.base };
    this.mudar({
      carregado: true, sessao, fila, falhas, ultimaSinc: snap?.ultimaSinc ?? null,
      perfil: this.base.perfis.find(p => p.id === sessao.userId) ?? null,
      dados: fila.reduce((d, f) => aplicar(d, f.op), this.base),
    });
    this.desligarTempoReal = this.backend.aoMudarDados(() => this.agendar(1500));
    await this.sincronizar();
  }

  /** Junta várias mudanças seguidas numa sincronização só. */
  agendar(ms = 300) {
    if (this.agendado) clearTimeout(this.agendado);
    this.agendado = setTimeout(() => { this.agendado = null; void this.sincronizar(); }, ms);
  }

  async sincronizar() {
    const s = this.estado.sessao;
    if (!s || this.estado.sincronizando) return;
    this.mudar({ sincronizando: true, erroSinc: null });
    const k = this.chaves(s.userId);
    try {
      // 1. envia a fila, na ordem em que foi feita
      for (const item of [...this.estado.fila]) {
        try {
          const foto = item.op.tipo === 'foto' ? await armazem.lerFoto(item.op.foto.id)
            : item.op.tipo === 'mensagem' && item.op.mensagem.foto_caminho ? await armazem.lerFoto(item.op.mensagem.id) : undefined;
          await this.backend.enviar(item.op, foto);
          await this.tirarDaFila(item.id);
        } catch (e) {
          if (e instanceof ErroEnvio && e.tipo === 'recusado') {
            const falhas = [{ descricao: descreverOp(item.op), motivo: e.message, em: Date.now() }, ...this.estado.falhas].slice(0, 30);
            this.mudar({ falhas });
            await armazem.gravar(k.falhas, falhas);
            await this.tirarDaFila(item.id);
          } else {
            throw e; // sem internet: para e tenta de novo depois
          }
        }
      }
      // 2. baixa tudo de novo e reaplica o que ainda estiver na fila
      const base = await this.backend.baixarTudo(s.userId);
      let perfil = base.perfis.find(p => p.id === s.userId) ?? null;
      if (!perfil) perfil = await this.backend.meuPerfil(s.userId);
      if (perfil && !base.perfis.some(p => p.id === perfil!.id)) base.perfis.push(perfil);
      this.base = base;
      const ultimaSinc = Date.now();
      await armazem.gravar(k.snap, { base, ultimaSinc });
      this.mudar({ perfil, ultimaSinc, online: true, dados: this.estado.fila.reduce((d, f) => aplicar(d, f.op), base) });
    } catch (e) {
      const rede = !(e instanceof ErroEnvio) || e.tipo === 'rede';
      this.mudar({ erroSinc: rede ? null : String((e as Error).message), online: rede ? false : this.estado.online });
    } finally {
      this.mudar({ sincronizando: false });
    }
  }

  private async tirarDaFila(id: string) {
    const s = this.estado.sessao!;
    const fila = this.estado.fila.filter(f => f.id !== id);
    this.mudar({ fila });
    await armazem.gravar(this.chaves(s.userId).fila, fila);
  }

  /** Registra uma alteração: aparece na hora e entra na fila de envio. */
  async executar(op: Op) {
    const s = this.estado.sessao;
    if (!s) return;
    const fila = [...this.estado.fila, { id: uid(), criadaEm: Date.now(), op, tentativas: 0 }];
    this.mudar({ fila, dados: aplicar(this.estado.dados, op) });
    await armazem.gravar(this.chaves(s.userId).fila, fila);
    this.agendar();
  }

  /**
   * Marca uma visita na agenda. Vai direto ao banco, que confere a vaga na hora:
   * sem internet não dá para marcar (a vaga poderia já ter sido pega por outra pessoa).
   */
  async reservarVisita(v: Omit<Visita, 'carro_id'>, encaixe: string | null): Promise<Visita> {
    const carro_id = await this.backend.reservarVisita({ ...v, carro_id: '' } as Visita, encaixe);
    const visita: Visita = { ...v, carro_id, encaixe_motivo: v.encaixe_motivo ?? null };
    const op = { tipo: 'visita', visita } as const;
    this.base = aplicar(this.base, op);
    this.mudar({ dados: aplicar(this.estado.dados, op) });
    this.agendar(500);
    return visita;
  }

  async guardarFoto(id: string, blob: Blob) { await armazem.gravarFoto(id, blob); }

  async foto(id: string, caminho: string): Promise<Blob | null> {
    const local = await armazem.lerFoto(id);
    if (local) return local;
    try {
      const b = await this.backend.baixarFoto(caminho);
      await armazem.gravarFoto(id, b);
      return b;
    } catch {
      return null;
    }
  }

  async limparFalhas() {
    const s = this.estado.sessao;
    if (!s) return;
    this.mudar({ falhas: [] });
    await armazem.gravar(this.chaves(s.userId).falhas, []);
  }

  async sair() {
    const s = this.estado.sessao;
    if (s) {
      // apaga os dados deste aparelho (a fila já foi conferida pela tela)
      const k = this.chaves(s.userId);
      await Promise.all([armazem.apagar(k.snap), armazem.apagar(k.fila), armazem.apagar(k.falhas)]);
    }
    await this.backend.sair();
    await this.trocarSessao(null);
  }
}

export const app = new Sincronizador();

export function useApp(): Estado {
  return useSyncExternalStore(app.assinar, app.ler, app.ler);
}
