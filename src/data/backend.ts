// Ligação com o Supabase: login, leitura de tudo que a pessoa pode ver,
// envio das operações da fila, fotos e avisos de mudança em tempo real.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Dados, Loja, Papel, Perfil } from '../domain/tipos';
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
  /** Manda por e-mail o link para criar uma nova senha. */
  pedirRecuperacao(email: string): Promise<void>;
  /** Define a nova senha de quem abriu o link do e-mail. */
  novaSenha(senha: string): Promise<void>;
  /** True se o app foi aberto pelo link de recuperação (antes de qualquer evento). */
  abriuLinkDeRecuperacao(): boolean;
  /** Link de recuperação que não funcionou (vencido ou já usado). */
  linkInvalido(): boolean;
  aoRecuperarSenha(cb: () => void): () => void;
  sair(): Promise<void>;
  lojasPublicas(): Promise<Loja[]>;
  meuPerfil(userId: string): Promise<Perfil | null>;
  baixarTudo(userId: string): Promise<Dados>;
  enviar(op: Op, foto?: Blob): Promise<void>;
  baixarFoto(caminho: string): Promise<Blob>;
  aoMudarDados(cb: () => void): () => void;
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

/** Lê o que o link do e-mail trouxe, antes de o supabase-js limpar o endereço. */
function lerLinkDoEmail() {
  if (typeof location === 'undefined') return { recuperacao: false, invalido: false };
  const p = new URLSearchParams(location.hash.replace(/^#/, ''));
  const q = new URLSearchParams(location.search);
  return {
    recuperacao: p.get('type') === 'recovery' || q.get('type') === 'recovery',
    invalido: !!(p.get('error_code') || p.get('error') || q.get('error_code')),
  };
}

function criarSupabase(sb: SupabaseClient, link: { recuperacao: boolean; invalido: boolean }): Backend {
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
    async pedirRecuperacao(email) {
      // o Supabase responde igual quando o e-mail não existe, então isto não revela quem tem cadastro
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      if (!error) return;
      if (ehRede(error)) throw new Error('Sem internet. Para recuperar a senha é preciso estar conectado.');
      if (/rate limit|only request this once|after \d+ seconds/i.test(error.message)) throw new Error('Muitos pedidos seguidos. Espere alguns minutos e tente de novo.');
      throw new Error(error.message);
    },
    async novaSenha(senha) {
      const { error } = await sb.auth.updateUser({ password: senha });
      if (!error) return;
      if (/different from the old/i.test(error.message)) throw new Error('Escolha uma senha diferente da anterior.');
      if (/at least|weak|characters/i.test(error.message)) throw new Error('Essa senha é fraca demais. Use pelo menos 8 caracteres.');
      if (ehRede(error)) throw new Error('Sem internet. Tente de novo quando a conexão voltar.');
      throw new Error(error.message);
    },
    abriuLinkDeRecuperacao: () => link.recuperacao,
    linkInvalido: () => link.invalido,
    aoRecuperarSenha(cb) {
      const { data } = sb.auth.onAuthStateChange(e => { if (e === 'PASSWORD_RECOVERY') cb(); });
      return () => data.subscription.unsubscribe();
    },
    async sair() { await sb.auth.signOut(); },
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
      const [lojas, perfis, servicos, empresas, ofertas, pedidos, itens, eventos, fotos, followups, lidos] = await Promise.all([
        tudo<Dados['lojas'][number]>('lojas'), tudo<Dados['perfis'][number]>('profiles'), tudo<Dados['servicos'][number]>('servicos'),
        tudo<Dados['empresas'][number]>('empresas'), tudo<Dados['ofertas'][number]>('ofertas'), tudo<Dados['pedidos'][number]>('pedidos'),
        tudo<Dados['itens'][number]>('itens'), tudo<Dados['eventos'][number]>('item_eventos'), tudo<Dados['fotos'][number]>('item_fotos'),
        tudo<Dados['followups'][number]>('followups'), tudo<{ user_id: string; chave: string }>('avisos_lidos'),
      ]);
      return { lojas, perfis, servicos, empresas, ofertas, pedidos, itens, eventos, fotos, followups, lidos: lidos.filter(l => l.user_id === userId).map(l => l.chave) };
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
      for (const t of ['pedidos', 'itens', 'item_eventos', 'item_fotos', 'followups', 'profiles', 'empresas', 'ofertas', 'servicos']) {
        canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => cb());
      }
      canal.subscribe();
      return () => { void sb.removeChannel(canal); };
    },
  };
}

const naoConfigurado: Backend = {
  configurado: false,
  sessao: async () => null, aoMudarSessao: () => () => {}, entrar: async () => {}, cadastrar: async () => {}, sair: async () => {},
  pedirRecuperacao: async () => {}, novaSenha: async () => {}, abriuLinkDeRecuperacao: () => false, linkInvalido: () => false, aoRecuperarSenha: () => () => {},
  lojasPublicas: async () => [], meuPerfil: async () => null,
  baixarTudo: async () => { throw new Error('Supabase não configurado'); },
  enviar: async () => { throw new ErroEnvio('rede', 'Supabase não configurado'); },
  baixarFoto: async () => { throw new Error('Supabase não configurado'); },
  aoMudarDados: () => () => {},
};

export function criarBackend(): Backend {
  if (!url || !chave) return naoConfigurado;
  const link = lerLinkDoEmail(); // antes do createClient, que limpa o endereço ao processar o link
  return criarSupabase(createClient(url, chave, { auth: { persistSession: true, autoRefreshToken: true } }), link);
}
