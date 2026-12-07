// Backend em memória usado SÓ nos testes de tela (vite build --mode e2e).
// O app publicado usa sempre o Supabase.
import { aplicar, type Op } from '../../src/data/ops';
import { ErroEnvio, type Backend, type Sessao } from '../../src/data/backend';
import { pedidosVisiveis } from '../../src/domain/regras';
import { dadosVazios, type Dados, type Perfil } from '../../src/domain/tipos';
import { gerarDados } from '../../scripts/dados-ficticios.mjs';

export { ErroEnvio };

const SENHA = 'senha-de-teste-e2e';
const w = window as unknown as { __offline?: boolean; __servidor?: Dados; __emailsDeRecuperacao?: string[]; __abrirLinkDeRecuperacao?: (email: string) => void };

function montar(): Dados {
  const g = gerarDados(Date.now());
  const id = (u: string) => `u-${u}`;
  return {
    ...dadosVazios(),
    lojas: g.lojas, servicos: g.servicos, empresas: g.empresas, ofertas: g.ofertas,
    perfis: g.pessoas.map((p: { usuario: string; nome: string; email: string; papel: Perfil['papel']; loja_id: string | null; status: Perfil['status'] }, i: number) =>
      ({ id: id(p.usuario), nome: p.nome, email: p.email, papel: p.papel, loja_id: p.loja_id, status: p.status, criado_em: new Date(Date.now() - (i + 1) * 3600_000).toISOString() })),
    pedidos: g.pedidos.map(({ vendedor, ...p }: { vendedor: string }) => ({ ...p, vendedor_id: id(vendedor) })),
    itens: g.itens,
    eventos: g.eventos.map(({ por_usuario, ...e }: { por_usuario: string | null }) => ({ ...e, por_id: por_usuario ? id(por_usuario) : null })),
    followups: g.followups.map(({ por_usuario, ...f }: { por_usuario: string }) => ({ ...f, por_id: id(por_usuario) })),
  };
}

const KEY = 'e2e-servidor';
const carregar = (): Dados => { try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch { /* */ } const d = montar(); localStorage.setItem(KEY, JSON.stringify(d)); return d; };
let servidor = carregar();
const lidos: Record<string, string[]> = JSON.parse(localStorage.getItem(KEY + '-lidos') ?? '{}');
const salvar = () => { localStorage.setItem(KEY, JSON.stringify(servidor)); localStorage.setItem(KEY + '-lidos', JSON.stringify(lidos)); w.__servidor = servidor; };
const fotos = new Map<string, Blob>();
const ouvintes = new Set<(s: Sessao | null) => void>();
// Recuperação de senha: o "e-mail" vai para w.__emailsDeRecuperacao e o teste "clica no link" com w.__abrirLinkDeRecuperacao.
const senhas: Record<string, string> = JSON.parse(localStorage.getItem(KEY + '-senhas') ?? '{}');
const ouvintesRecuperacao = new Set<() => void>();
w.__emailsDeRecuperacao = [];
let sessao: Sessao | null = JSON.parse(sessionStorage.getItem('e2e-sessao') ?? 'null');
const rede = () => { if (w.__offline) throw new ErroEnvio('rede', 'Failed to fetch'); };
const espera = () => new Promise(r => setTimeout(r, 40));

export function criarBackend(): Backend {
  return {
    configurado: true,
    async sessao() { return sessao; },
    aoMudarSessao(cb) { ouvintes.add(cb); return () => ouvintes.delete(cb); },
    async entrar(email, senha) {
      rede(); await espera();
      const p = servidor.perfis.find(x => x.email === email.toLowerCase());
      if (!p || senha !== (senhas[p.email] ?? SENHA)) throw new Error('E-mail ou senha incorretos.');
      sessao = { userId: p.id, email: p.email }; sessionStorage.setItem('e2e-sessao', JSON.stringify(sessao)); ouvintes.forEach(cb => cb(sessao));
    },
    async cadastrar(email, _senha, d) {
      rede(); await espera();
      if (servidor.perfis.some(x => x.email === email)) throw new Error('Já existe um cadastro com este e-mail.');
      const p: Perfil = { id: `u-${crypto.randomUUID().slice(0, 8)}`, nome: d.nome, email, papel: d.papel === 'admin' ? 'vend' : d.papel, loja_id: d.loja_id, status: 'pendente', criado_em: new Date().toISOString() };
      servidor.perfis.push(p); salvar();
      sessao = { userId: p.id, email }; sessionStorage.setItem('e2e-sessao', JSON.stringify(sessao)); ouvintes.forEach(cb => cb(sessao));
    },
    async pedirRecuperacao(email) {
      rede(); await espera();
      // como no Supabase: responde igual exista ou não o cadastro, mas só manda e-mail se existir
      if (servidor.perfis.some(x => x.email === email.toLowerCase())) w.__emailsDeRecuperacao!.push(email.toLowerCase());
    },
    async novaSenha(senha) {
      rede(); await espera();
      const p = servidor.perfis.find(x => x.id === sessao?.userId);
      if (!p) throw new Error('Auth session missing!');
      if (senha === (senhas[p.email] ?? SENHA)) throw new Error('Escolha uma senha diferente da anterior.');
      senhas[p.email] = senha; localStorage.setItem(KEY + '-senhas', JSON.stringify(senhas));
      sessionStorage.removeItem('e2e-recuperando');
    },
    abriuLinkDeRecuperacao: () => sessionStorage.getItem('e2e-recuperando') === '1',
    linkInvalido: () => location.hash.includes('error_code'),
    aoRecuperarSenha(cb) { ouvintesRecuperacao.add(cb); return () => ouvintesRecuperacao.delete(cb); },
    async sair() { sessao = null; sessionStorage.removeItem('e2e-sessao'); ouvintes.forEach(cb => cb(null)); },
    async lojasPublicas() { rede(); return servidor.lojas; },
    async meuPerfil(id) { rede(); return servidor.perfis.find(p => p.id === id) ?? null; },
    async baixarTudo(userId) {
      rede(); await espera();
      const eu = servidor.perfis.find(p => p.id === userId);
      if (!eu || eu.status !== 'ativo') return { ...dadosVazios(), lojas: servidor.lojas, perfis: eu ? [eu] : [] };
      const peds = pedidosVisiveis(servidor, eu), ids = new Set(peds.map(p => p.id));
      const itens = servidor.itens.filter(i => ids.has(i.pedido_id)), its = new Set(itens.map(i => i.id));
      return {
        ...servidor, pedidos: peds, itens,
        perfis: servidor.perfis.filter(p => p.id === eu.id || p.status === 'ativo' || eu.papel === 'admin' || (eu.papel === 'resp' && p.loja_id === eu.loja_id)),
        eventos: servidor.eventos.filter(e => its.has(e.item_id)), fotos: servidor.fotos.filter(f => its.has(f.item_id)), followups: servidor.followups.filter(f => its.has(f.item_id)),
        lidos: lidos[userId] ?? [],
      };
    },
    async enviar(op: Op, foto?: Blob) {
      rede(); await espera();
      if (op.tipo === 'lido') { lidos[sessao!.userId] = [...new Set([...(lidos[sessao!.userId] ?? []), ...op.chaves])]; return salvar(); }
      if (op.tipo === 'followup') {
        const it = servidor.itens.find(i => i.id === op.followup.item_id), p = servidor.pedidos.find(x => x.id === it?.pedido_id);
        if (p?.vendedor_id !== sessao!.userId) throw new ErroEnvio('recusado', 'new row violates row-level security policy');
      }
      if (op.tipo === 'foto' && foto) fotos.set(op.foto.caminho, foto);
      servidor = aplicar(servidor, op); salvar();
    },
    async baixarFoto(caminho) { rede(); const b = fotos.get(caminho); if (!b) throw new Error('sem foto'); return b; },
    aoMudarDados() { return () => {}; },
  };
}

// Simula quem clica no link do e-mail: abre uma sessão de recuperação para essa pessoa.
w.__abrirLinkDeRecuperacao = (email: string) => {
  const p = servidor.perfis.find(x => x.email === email.toLowerCase());
  if (!p) return;
  sessao = { userId: p.id, email: p.email };
  sessionStorage.setItem('e2e-sessao', JSON.stringify(sessao)); sessionStorage.setItem('e2e-recuperando', '1');
  ouvintesRecuperacao.forEach(cb => cb()); ouvintes.forEach(cb => cb(sessao));
};
