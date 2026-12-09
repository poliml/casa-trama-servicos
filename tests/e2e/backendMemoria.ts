// Backend em memória usado SÓ nos testes de tela (vite build --mode e2e).
// O app publicado usa sempre o Supabase.
import { aplicar, type Op } from '../../src/data/ops';
import { ErroEnvio, type Backend, type Sessao } from '../../src/data/backend';
import { participaVisita } from '../../src/domain/chat';
import { CONFIG_PADRAO, duracaoDo, escolherCarro, vagas } from '../../src/domain/agenda';
import { hojeISO, pedidosVisiveis } from '../../src/domain/regras';
import { dadosVazios, type Dados, type Perfil, type TipoVisita, type Turno } from '../../src/domain/tipos';
import { gerarDados } from '../../scripts/dados-ficticios.mjs';

export { ErroEnvio };

const SENHA = 'senha-de-teste-e2e';
const w = window as unknown as { __offline?: boolean; __servidor?: Dados };

// Bairros fictícios em volta da base, para a agenda de exemplo ter regiões diferentes.
const REGIOES = [
  { id: 'e0000000-0000-4000-8000-000000000001', nome: 'Centro', min_base: 10, ativo: true },
  { id: 'e0000000-0000-4000-8000-000000000002', nome: 'Zona Norte', min_base: 25, ativo: true },
  { id: 'e0000000-0000-4000-8000-000000000003', nome: 'Zona Sul', min_base: 30, ativo: true },
  { id: 'e0000000-0000-4000-8000-000000000004', nome: 'Zona Leste', min_base: 35, ativo: true },
  { id: 'e0000000-0000-4000-8000-000000000005', nome: 'Zona Oeste', min_base: 20, ativo: true },
];
// bairro fictício → índice da região
const BAIRROS: [string, number][] = [
  ['Parque das Flores', 1], ['Vila Nova', 2], ['Jardim Aurora', 3], ['Bairro Alto', 1], ['Centro', 0],
  ['Vila Serena', 4], ['Recanto Verde', 2], ['Jardim do Lago', 3], ['Morada do Sol', 4], ['Alto da Colina', 0],
];
const RUAS = ['Rua das Acácias', 'Rua dos Ipês', 'Av. das Palmeiras', 'Rua das Hortênsias', 'Rua dos Jasmins', 'Rua das Violetas', 'Av. Brasil', 'Rua do Bosque', 'Rua da Paz', 'Alameda dos Pinheiros'];
const CLIENTES = ['Helena Costa', 'Carlos Mendes', 'Patrícia Gomes', 'Ricardo Nunes', 'Fernanda Lima', 'Gustavo Rocha', 'Juliana Prado', 'Marcelo Dias', 'Beatriz Faria',
  'Rodrigo Alves', 'Camila Torres', 'Eduardo Pires', 'Larissa Souza', 'Thiago Martins', 'Aline Castro', 'Bruno Teixeira', 'Sandra Alves', 'Vanessa Pinto', 'Otávio Peixoto', 'Renata Moraes'];

/**
 * Agenda de exemplo: dois carros e uma semana de coletas, entregas e home tests,
 * em bairros fictícios. Amanhã de manhã fica lotado de propósito (testes de tela).
 */
function agendaFicticia(d: Dados): Pick<Dados, 'carros' | 'regioes' | 'visitas' | 'logistica' | 'mensagens'> {
  const logistica = { ...CONFIG_PADRAO, base_end: 'Rua da Base, 100 - Centro' };
  const regioes = REGIOES;
  const mot = d.perfis.find(p => p.papel === 'mot');
  const vends = d.perfis.filter(p => p.papel === 'vend' && p.status === 'ativo');
  const carros = [
    { id: 'c0000000-0000-4000-8000-000000000001', nome: 'Carro 1', motorista_id: mot?.id ?? null, min_manha: 240, min_tarde: 240, ativo: true },
    { id: 'c0000000-0000-4000-8000-000000000002', nome: 'Carro 2', motorista_id: null, min_manha: 240, min_tarde: 240, ativo: true },
  ];
  const base: Dados = { ...d, carros, regioes, visitas: [], logistica };
  const peds = d.pedidos.filter(p => p.logistica === 'motorista');
  // [dia a partir de hoje, turno, tipos]: c = coleta, e = entrega, h = home test
  const plano: [number, Turno, string][] = [
    [0, 'manha', 'cehce'], [0, 'tarde', 'chec'],
    [1, 'manha', 'hhchhch'], [1, 'tarde', 'ceh'],
    [2, 'manha', 'cceh'], [2, 'tarde', 'hhe'],
    [3, 'manha', 'chec'], [3, 'tarde', 'cchhe'],
    [4, 'manha', 'hce'], [4, 'tarde', 'chhc'],
    [5, 'manha', 'cc'], [6, 'manha', ''],
  ];
  const tipoDe: Record<string, TipoVisita> = { c: 'coleta', e: 'entrega', h: 'home_test' };
  let n = 0;
  for (const [dia, turno, tipos] of plano) {
    const data = hojeISO(Date.now() + dia * 86_400_000);
    for (const letra of tipos) {
      const i = n++;
      const tipo = tipoDe[letra];
      const [bairro, r] = BAIRROS[(i * 7) % BAIRROS.length];
      const p = tipo === 'home_test' ? undefined : peds[i % Math.max(1, peds.length)];
      const vend = vends[i % Math.max(1, vends.length)];
      const pt = { regiao_id: i % 11 === 10 ? null : regioes[r].id }; // de vez em quando, uma sem região
      const nova = { ...pt, duracao_min: duracaoDo(tipo, logistica) };
      const vaga = escolherCarro(vagas(base, data, turno, nova), true)!;
      base.visitas.push({
        id: `d0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, tipo, pedido_id: p?.id ?? null,
        loja_id: p?.loja_id ?? vend?.loja_id ?? d.lojas[i % d.lojas.length].id,
        cliente_nome: p?.cliente_nome ?? CLIENTES[i % CLIENTES.length], cliente_tel: p?.cliente_tel || `(11) 9${String(8000 + i * 37).padStart(4, '0')}-${String(1000 + i * 91).slice(-4)}`,
        endereco: `${RUAS[i % RUAS.length]}, ${120 + i * 13} - ${bairro}`, ...pt, data, turno, carro_id: vaga.carro.id, duracao_min: nova.duracao_min,
        situacao: dia === 0 && turno === 'manha' && i < 2 ? 'feita' : 'marcada',
        obs: i % 6 === 3 ? 'Ligar antes de chegar' : i % 6 === 5 ? 'Portão azul, interfone 12' : '',
        encaixe_motivo: vaga.cabe ? null : 'Cliente só pode neste horário', criado_por: p?.vendedor_id ?? vend?.id ?? null,
        criado_por_nome: (p ? d.perfis.find(x => x.id === p.vendedor_id)?.nome : vend?.nome) ?? 'Vendedor', criado_em: new Date().toISOString(),
      });
    }
  }
  return { carros, regioes, visitas: base.visitas, logistica, mensagens: conversasFicticias(base.visitas, carros[0].id, mot?.id, d) };
}

/** Algumas conversas entre quem marcou a visita e o motorista do Carro 1, nos próximos dias. */
function conversasFicticias(visitas: Dados['visitas'], carro1: string, mot: string | undefined, d: Dados): Dados['mensagens'] {
  if (!mot) return [];
  const nome = (id: string) => d.perfis.find(p => p.id === id)?.nome ?? '';
  const hoje = hojeISO(), amanha = hojeISO(Date.now() + 86_400_000);
  const doCarro = visitas.filter(v => v.carro_id === carro1 && v.criado_por && (v.data === hoje || v.data === amanha) && v.situacao === 'marcada')
    .sort((a, b) => Number(b.criado_por === 'u-ana') - Number(a.criado_por === 'u-ana'));
  const roteiros: [boolean, string, boolean][][] = [
    [[false, 'Cliente pediu para ligar antes', true], [true, 'Combinado, ligo 15 min antes', false], [false, 'Ela disse que o tapete é grande, 3x4', false]],
    [[true, 'A caminho', true], [true, 'Endereço não confere', true], [false, 'É a casa dos fundos, portão verde. Cliente confirmou agora.', false]],
    [[false, 'Cliente confirmou', true]],
    [[true, 'Cliente não atende', true]],
  ];
  const out: Dados['mensagens'] = [];
  let n = 0;
  doCarro.slice(0, roteiros.length).forEach((v, i) => {
    roteiros[i].forEach(([doMot, texto, rapida], j) => {
      const autor = doMot ? mot : v.criado_por!;
      out.push({
        id: `f0000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, visita_id: v.id, autor_id: autor, autor_nome: nome(autor),
        texto, foto_caminho: null, rapida, criado_em: new Date(Date.now() - (90 - i * 20 - j * 6) * 60_000).toISOString(),
      });
    });
  });
  return out;
}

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

/** Alguns itens de pedidos com motorista já voltaram da empresa: entregas para mostrar na prévia. */
function prontosParaEntrega(d: Dados): Dados {
  const alvo = d.itens.filter(i => !i.interno && ['enviado', 'servico'].includes(i.etapa)
    && d.pedidos.find(p => p.id === i.pedido_id)?.logistica === 'motorista').slice(0, 3);
  const em = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  const eventos = alvo.flatMap((i, k) => ([['pronto', 30 + k], ['recebido', 20 + k]] as const).map(([etapa, h]) =>
    ({ id: `e0000000-0000-4000-8000-${String(k * 2 + (etapa === 'pronto' ? 1 : 2)).padStart(12, '0')}`, item_id: i.id, etapa, em: em(h), por_nome: 'João', por_id: 'u-joao' })));
  const ids = new Set(alvo.map(i => i.id));
  return { ...d, eventos: [...d.eventos, ...eventos], itens: d.itens.map(i => (ids.has(i.id) ? { ...i, etapa: 'recebido' as const, etapa_em: eventos.filter(e => e.item_id === i.id).at(-1)!.em } : i)) };
}

function montarComAgenda(): Dados {
  const d = prontosParaEntrega(montar());
  return { ...d, ...agendaFicticia(d) };
}

const KEY = 'e2e-servidor-v5'; // mude a versão quando os dados de exemplo mudarem: a prévia guarda no navegador
const carregar = (): Dados => { try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch { /* */ } const d = montarComAgenda(); localStorage.setItem(KEY, JSON.stringify(d)); return d; };
let servidor = carregar();
const lidos: Record<string, string[]> = JSON.parse(localStorage.getItem(KEY + '-lidos') ?? '{}');
const conversas: Record<string, Record<string, string>> = JSON.parse(localStorage.getItem(KEY + '-conversas') ?? '{}');
const salvar = () => {
  localStorage.setItem(KEY, JSON.stringify(servidor)); localStorage.setItem(KEY + '-lidos', JSON.stringify(lidos));
  localStorage.setItem(KEY + '-conversas', JSON.stringify(conversas)); w.__servidor = servidor;
};
const fotos = new Map<string, Blob>();
const ouvintes = new Set<(s: Sessao | null) => void>();
let sessao: Sessao | null = JSON.parse(sessionStorage.getItem('e2e-sessao') ?? 'null');
// Simula abrir o link do e-mail de recuperação: /nova-senha abre a sessão de quem pediu.
const doLink = location.pathname === '/nova-senha' ? localStorage.getItem('e2e-ultimo-link') : null;
if (doLink) {
  const p = servidor.perfis.find(x => x.id === doLink);
  if (p) { sessao = { userId: p.id, email: p.email }; sessionStorage.setItem('e2e-sessao', JSON.stringify(sessao)); }
  localStorage.removeItem('e2e-ultimo-link');
}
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
      if (!p || senha !== SENHA) throw new Error('E-mail ou senha incorretos.');
      sessao = { userId: p.id, email: p.email }; sessionStorage.setItem('e2e-sessao', JSON.stringify(sessao)); ouvintes.forEach(cb => cb(sessao));
    },
    async cadastrar(email, _senha, d) {
      rede(); await espera();
      if (servidor.perfis.some(x => x.email === email)) throw new Error('Já existe um cadastro com este e-mail.');
      const p: Perfil = { id: `u-${crypto.randomUUID().slice(0, 8)}`, nome: d.nome, email, papel: d.papel === 'admin' ? 'vend' : d.papel, loja_id: d.loja_id, status: 'pendente', criado_em: new Date().toISOString() };
      servidor.perfis.push(p); salvar();
      sessao = { userId: p.id, email }; sessionStorage.setItem('e2e-sessao', JSON.stringify(sessao)); ouvintes.forEach(cb => cb(sessao));
    },
    async sair() { sessao = null; sessionStorage.removeItem('e2e-sessao'); ouvintes.forEach(cb => cb(null)); },
    async pedirNovaSenha(email) {
      rede(); await espera();
      const p = servidor.perfis.find(x => x.email === email.toLowerCase());
      if (p) { localStorage.setItem('e2e-ultimo-link', p.id); }
    },
    async definirNovaSenha(senha) {
      rede(); await espera();
      if (!sessao) throw new Error('O link expirou. Peça um novo e-mail de recuperação.');
      if (senha === SENHA) throw new Error('A nova senha precisa ser diferente da atual.');
    },
    aoRecuperarSenha() { return () => {}; },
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
        eventos: servidor.eventos.filter(e => its.has(e.item_id)), fotos: servidor.fotos.filter(f => its.has(f.item_id)), followups: servidor.followups.filter(f => its.has(f.item_id)), ocorrencias: (servidor.ocorrencias ?? []).filter(o => its.has(o.item_id)),
        lidos: lidos[userId] ?? [],
        mensagens: (servidor.mensagens ?? []).filter(m => { const v = servidor.visitas.find(x => x.id === m.visita_id); return !!v && participaVisita(eu, v, servidor); }),
        conversas: conversas[userId] ?? {},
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
      if (op.tipo === 'conversa_lida') { conversas[sessao!.userId] = aplicar({ ...dadosVazios(), conversas: conversas[sessao!.userId] ?? {} }, op).conversas; return salvar(); }
      if (op.tipo === 'mensagem') {
        const eu = servidor.perfis.find(p => p.id === sessao!.userId)!, v = servidor.visitas.find(x => x.id === op.mensagem.visita_id);
        if (!v || !participaVisita(eu, v, servidor)) throw new ErroEnvio('recusado', 'new row violates row-level security policy');
        if (op.mensagem.foto_caminho && foto) fotos.set(op.mensagem.foto_caminho, foto);
        servidor = aplicar(servidor, { tipo: 'mensagem', mensagem: { ...op.mensagem, autor_id: eu.id, autor_nome: eu.nome } }); return salvar();
      }
      servidor = aplicar(servidor, op); salvar();
    },
    async baixarFoto(caminho) { rede(); const b = fotos.get(caminho); if (!b) throw new Error('sem foto'); return b; },
    aoMudarDados() { return () => {}; },
    async reservarVisita(v, encaixe) {
      rede(); await espera();
      const eu = servidor.perfis.find(p => p.id === sessao?.userId);
      if (!eu || eu.papel === 'mot') throw new ErroEnvio('recusado', 'Sem permissão para marcar visitas');
      const ja = servidor.visitas.find(x => x.id === v.id);
      if (ja) return ja.carro_id;
      const cfg = servidor.logistica ?? CONFIG_PADRAO;
      const nova = { regiao_id: v.regiao_id, duracao_min: duracaoDo(v.tipo, cfg) };
      const podeEncaixar = !!encaixe?.trim() && (eu.papel === 'admin' || eu.papel === 'resp');
      const vaga = escolherCarro(vagas(servidor, v.data, v.turno, nova), podeEncaixar);
      if (!vaga) throw new ErroEnvio('recusado', 'Turno lotado: nenhum carro tem tempo livre para esta visita');
      servidor.visitas.push({ ...v, carro_id: vaga.carro.id, duracao_min: nova.duracao_min, encaixe_motivo: vaga.cabe ? null : encaixe!.trim(), criado_por: eu.id, criado_por_nome: eu.nome });
      salvar();
      return vaga.carro.id;
    },
  };
}
