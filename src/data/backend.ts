// Ligação com o Supabase: login, leitura de tudo que a pessoa pode ver,
// envio das operações da fila, fotos e avisos de mudança em tempo real.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Carro, ConfigLogistica, Dados, Loja, Mensagem, Papel, Perfil, Regiao, Visita } from '../domain/tipos';
import type { Op } from './ops';

export interface Sessao { userId: string; email: string }

/** Erro de envio: 'rede' tenta de novo depois; 'recusado' foi negado pelo banco. */
export class ErroEnvio extends Error {
  constructor(public tipo: 'rede' | 'recusado', mensagem: string) { super(mensagem); }
}

export interface Backend {
  configurado: boolean;
  sessao(): Promise<Sessao | null>;
  aoMudarSessao(cb: (s: Sessao | null) => void): () => void;
  entrar(email: string, senha: string): Promise<void>;
  cadastrar(email: string, senha: string, dados: { nome: string; papel: Papel; loja_id: string }): Promise<void>;
  sair(): Promise<void>;
  /** Envia o e-mail com o link para criar uma nova senha. */
  pedirNovaSenha(email: string): Promise<void>;
  /** Grava a nova senha da sessão aberta pelo link do e-mail. */
  definirNovaSenha(senha: string): Promise<void>;
  /** Avisa quando a pessoa abriu o app pelo link de recuperação. */
  aoRecuperarSenha(cb: () => void): () => void;
  lojasPublicas(): Promise<Loja[]>;
  meuPerfil(userId: string): Promise<Perfil | null>;
  baixarTudo(userId: string): Promise<Dados>;
  enviar(op: Op, foto?: Blob): Promise<void>;
  baixarFoto(caminho: string): Promise<Blob>;
  aoMudarDados(cb: () => void): () => void;
  /** Marca a visita conferindo a vaga no banco; devolve o carro escolhido. Precisa de internet. */
  reservarVisita(v: Visita, encaixe: string | null): Promise<string>;
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const ehRede = (e: unknown) => {
  const m = String((e as { message?: string })?.message ?? e);
  return typeof navigator !== 'undefined' && !navigator.onLine || /fetch|network|Failed to|timeout|NetworkError|Load failed/i.test(m);
};

function checa(r: { error: { message: string; code?: string } | null }) {
  if (!r.error) return;
  if (ehRede(r.error)) throw new ErroEnvio('rede', r.error.message);
  throw new ErroEnvio('recusado', r.error.message);
}

function traduzErroSenha(m: string) {
  if (/sending .*email|smtp/i.test(m)) return 'Não conseguimos enviar o e-mail agora. Tente de novo mais tarde ou fale com o administrador.';
  if (/rate limit|security purposes|too many/i.test(m)) return 'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.';
  if (/different from the old/i.test(m)) return 'A nova senha precisa ser diferente da atual.';
  if (/session|jwt|expired|missing/i.test(m)) return 'O link expirou. Peça um novo e-mail de recuperação.';
  if (/password/i.test(m) && /least|weak|short/i.test(m)) return 'Senha fraca. Use pelo menos 8 caracteres.';
  if (ehRede(m)) return 'Sem internet. Tente de novo quando a conexão voltar.';
  return m;
}

function criarSupabase(sb: SupabaseClient): Backend {
  const tudo = async <T,>(tabela: string): Promise<T[]> => {
    const out: T[] = [];
    for (let de = 0; ; de += 1000) {
      const r = await sb.from(tabela).select('*').range(de, de + 999);
      if (r.error) throw new ErroEnvio(ehRede(r.error) ? 'rede' : 'recusado', r.error.message);
      out.push(...(r.data as T[]));
      if (r.data.length < 1000) return out;
    }
  };
  return {
    configurado: true,
    async sessao() {
      const { data } = await sb.auth.getSession();
      const u = data.session?.user;
      return u ? { userId: u.id, email: u.email ?? '' } : null;
    },
    aoMudarSessao(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => cb(s?.user ? { userId: s.user.id, email: s.user.email ?? '' } : null));
      return () => data.subscription.unsubscribe();
    },
    async entrar(email, senha) {
      const { error } = await sb.auth.signInWithPassword({ email, password: senha });
      if (error) throw new Error(/invalid/i.test(error.message) ? 'E-mail ou senha incorretos.' : error.message);
    },
    async cadastrar(email, senha, dados) {
      const { error } = await sb.auth.signUp({ email, password: senha, options: { data: dados } });
      if (error) throw new Error(/registered|exists/i.test(error.message) ? 'Já existe um cadastro com este e-mail.' : error.message);
    },
    async sair() { await sb.auth.signOut(); },
    async pedirNovaSenha(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/nova-senha` });
      if (error) throw new Error(traduzErroSenha(error.message));
    },
    async definirNovaSenha(senha) {
      const { error } = await sb.auth.updateUser({ password: senha });
      if (error) throw new Error(traduzErroSenha(error.message));
    },
    aoRecuperarSenha(cb) {
      const { data } = sb.auth.onAuthStateChange(e => { if (e === 'PASSWORD_RECOVERY') cb(); });
      return () => data.subscription.unsubscribe();
    },
    async lojasPublicas() {
      const r = await sb.from('lojas').select('*').order('curto');
      if (r.error) throw new Error(r.error.message);
      return r.data as Loja[];
    },
    async meuPerfil(userId) {
      const r = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (r.error) throw new ErroEnvio(ehRede(r.error) ? 'rede' : 'recusado', r.error.message);
      return r.data as Perfil | null;
    },
    async baixarTudo(userId) {
      const [lojas, perfis, servicos, empresas, ofertas, pedidos, itens, eventos, fotos, followups, ocorrencias, lidos] = await Promise.all([
        tudo<Dados['lojas'][number]>('lojas'), tudo<Dados['perfis'][number]>('profiles'), tudo<Dados['servicos'][number]>('servicos'),
        tudo<Dados['empresas'][number]>('empresas'), tudo<Dados['ofertas'][number]>('ofertas'), tudo<Dados['pedidos'][number]>('pedidos'),
        tudo<Dados['itens'][number]>('itens'), tudo<Dados['eventos'][number]>('item_eventos'), tudo<Dados['fotos'][number]>('item_fotos'),
        tudo<Dados['followups'][number]>('followups'), tudo<Dados['ocorrencias'][number]>('ocorrencias'), tudo<{ user_id: string; chave: string }>('avisos_lidos'),
      ]);
      // a agenda (migração 0005) pode ainda não existir no banco: sem ela, o resto do app segue normal
      const [carros, regioes, visitas, logistica, mensagens, conversas] = await Promise.all([
        tudo<Carro>('carros').catch(() => []), tudo<Regiao>('regioes').catch(() => []), tudo<Visita>('visitas').catch(() => []), tudo<ConfigLogistica>('logistica_config').catch(() => []),
        tudo<Mensagem>('mensagens').catch(() => []), tudo<{ user_id: string; visita_id: string; lido_em: string }>('conversas_lidas').catch(() => []),
      ]);
      return {
        lojas, perfis, servicos, empresas, ofertas, pedidos, itens, eventos, fotos, followups, ocorrencias, lidos: lidos.filter(l => l.user_id === userId).map(l => l.chave),
        carros, regioes, visitas, logistica: logistica[0] ?? null,
        mensagens, conversas: Object.fromEntries(conversas.filter(c => c.user_id === userId).map(c => [c.visita_id, c.lido_em])),
      };
    },
    async enviar(op, foto) {
      try {
        switch (op.tipo) {
          case 'pedido': {
            // ignoreDuplicates: se o envio caiu no meio, reenviar não duplica nada
            checa(await sb.from('pedidos').upsert(op.pedido, { onConflict: 'id', ignoreDuplicates: true }));
            checa(await sb.from('itens').upsert(op.itens, { onConflict: 'id', ignoreDuplicates: true }));
            checa(await sb.from('item_eventos').upsert(op.eventos, { onConflict: 'id', ignoreDuplicates: true }));
            return;
          }
          case 'evento': return checa(await sb.from('item_eventos').upsert(op.evento, { onConflict: 'id', ignoreDuplicates: true }));
          case 'foto': {
            if (foto) {
              const r = await sb.storage.from('fotos').upload(op.foto.caminho, foto, { contentType: 'image/jpeg', upsert: true });
              if (r.error) throw new ErroEnvio(ehRede(r.error) ? 'rede' : 'recusado', r.error.message);
            }
            return checa(await sb.from('item_fotos').upsert(op.foto, { onConflict: 'id', ignoreDuplicates: true }));
          }
          case 'ocorrencia': return checa(await sb.from('ocorrencias').upsert(op.ocorrencia, { onConflict: 'id', ignoreDuplicates: true }));
          case 'followup': return checa(await sb.from('followups').upsert(op.followup, { onConflict: 'id', ignoreDuplicates: true }));
          case 'lido': return checa(await sb.from('avisos_lidos').upsert(op.chaves.map(chave => ({ chave })), { onConflict: 'user_id,chave', ignoreDuplicates: true }));
          case 'empresa': {
            checa(await sb.from('empresas').upsert(op.empresa));
            checa(await sb.from('ofertas').delete().eq('empresa_id', op.empresa.id));
            if (op.ofertas.length) checa(await sb.from('ofertas').insert(op.ofertas));
            return;
          }
          case 'empresa_excluir': return checa(await sb.from('empresas').delete().eq('id', op.id));
          case 'servico': return checa(await sb.from('servicos').upsert(op.servico));
          case 'cadastro': return checa(await sb.rpc('decidir_cadastro', { alvo: op.perfilId, aprovar: op.aprovar }));
          case 'visita': return; // já está no banco: foi aceita por reservarVisita
          case 'visita_situacao': return checa(await sb.rpc('mudar_visita', { vid: op.id, nova: op.situacao, nota: op.nota }));
          case 'carro': return checa(await sb.from('carros').upsert(op.carro));
          case 'regiao': return checa(await sb.from('regioes').upsert(op.regiao));
          case 'logistica': return checa(await sb.from('logistica_config').update(op.config).eq('id', true));
          case 'mensagem': {
            const m = op.mensagem;
            if (m.foto_caminho && foto) {
              const r = await sb.storage.from('fotos').upload(m.foto_caminho, foto, { contentType: 'image/jpeg', upsert: true });
              if (r.error) throw new ErroEnvio(ehRede(r.error) ? 'rede' : 'recusado', r.error.message);
            }
            return checa(await sb.from('mensagens').upsert({ id: m.id, visita_id: m.visita_id, texto: m.texto, foto_caminho: m.foto_caminho, rapida: m.rapida, criado_em: m.criado_em },
              { onConflict: 'id', ignoreDuplicates: true }));
          }
          case 'conversa_lida': return checa(await sb.from('conversas_lidas').upsert({ visita_id: op.visita_id, lido_em: op.em }, { onConflict: 'user_id,visita_id' }));
        }
      } catch (e) {
        if (e instanceof ErroEnvio) throw e;
        throw new ErroEnvio(ehRede(e) ? 'rede' : 'recusado', String((e as Error)?.message ?? e));
      }
    },
    async baixarFoto(caminho) {
      const r = await sb.storage.from('fotos').download(caminho);
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
    aoMudarDados(cb) {
      const canal = sb.channel('mudancas');
      for (const t of ['pedidos', 'itens', 'item_eventos', 'item_fotos', 'followups', 'ocorrencias', 'profiles', 'empresas', 'ofertas', 'servicos', 'carros', 'regioes', 'visitas', 'logistica_config', 'mensagens']) {
        canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => cb());
      }
      canal.subscribe();
      return () => { void sb.removeChannel(canal); };
    },
    async reservarVisita(v, encaixe) {
      try {
        const r = await sb.rpc('reservar_visita', { v, encaixe });
        checa(r);
        return r.data as string;
      } catch (e) {
        if (e instanceof ErroEnvio) throw e;
        throw new ErroEnvio(ehRede(e) ? 'rede' : 'recusado', String((e as Error)?.message ?? e));
      }
    },
  };
}

const naoConfigurado: Backend = {
  configurado: false,
  sessao: async () => null, aoMudarSessao: () => () => {}, entrar: async () => {}, cadastrar: async () => {}, sair: async () => {},
  pedirNovaSenha: async () => {}, definirNovaSenha: async () => {}, aoRecuperarSenha: () => () => {},
  lojasPublicas: async () => [], meuPerfil: async () => null,
  baixarTudo: async () => { throw new Error('Supabase não configurado'); },
  enviar: async () => { throw new ErroEnvio('rede', 'Supabase não configurado'); },
  baixarFoto: async () => { throw new Error('Supabase não configurado'); },
  aoMudarDados: () => () => {},
  reservarVisita: async () => { throw new ErroEnvio('rede', 'Supabase não configurado'); },
};

export function criarBackend(): Backend {
  if (!url || !chave) return naoConfigurado;
  return criarSupabase(createClient(url, chave, { auth: { persistSession: true, autoRefreshToken: true } }));
}
