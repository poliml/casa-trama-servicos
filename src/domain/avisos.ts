// Avisos dentro do app, calculados a partir dos dados (funciona offline).
// Cada aviso tem uma chave; as chaves lidas ficam salvas por pessoa.
import { etapaConcluida, infoItem, nomeCurto } from './regras';
import type { Dados, Perfil } from './tipos';
import { PAPEIS } from './tipos';

export type TipoAviso = 'chegou' | 'retirada' | 'entrega' | 'cadastro' | 'atrasado' | 'problema';

export interface Aviso {
  chave: string;
  tipo: TipoAviso;
  titulo: string;
  texto: string;
  em: number;
  pedidoId?: string;
  persistente: boolean; // atrasos não somem ao serem lidos
}

export function avisosPara(dados: Dados, eu: Perfil, agora = Date.now()): Aviso[] {
  const out: Aviso[] = [];
  const loja = (id: string) => dados.lojas.find(l => l.id === id)?.curto ?? id;
  for (const it of dados.itens) {
    const p = dados.pedidos.find(x => x.id === it.pedido_id);
    if (!p) continue;
    const evs = dados.eventos.filter(e => e.item_id === it.id);
    // chegou / ficou pronto: para o vendedor do pedido
    if (eu.papel === 'vend' && p.vendedor_id === eu.id) {
      const fim = evs.find(e => e.etapa === etapaConcluida(it));
      if (fim && it.etapa !== 'cancelado') out.push({
        chave: `chegou:${fim.id}`, tipo: 'chegou', em: new Date(fim.em).getTime(), pedidoId: p.id, persistente: false,
        titulo: it.interno ? `${nomeCurto(dados, it)} está pronto` : `${nomeCurto(dados, it)} chegou na loja`,
        texto: `Pedido ${p.numero} · ${p.cliente_nome} · por ${fim.por_nome}`,
      });
    }
    // retiradas e entregas: para o motorista
    if (eu.papel === 'mot' && p.logistica === 'motorista') {
      if (it.etapa === 'retirada') {
        const ev = evs.find(e => e.etapa === 'retirada');
        out.push({ chave: `retirada:${it.id}`, tipo: 'retirada', em: ev ? new Date(ev.em).getTime() : new Date(it.criado_em).getTime(), pedidoId: p.id, persistente: false,
          titulo: `Nova retirada · Pedido ${p.numero}`, texto: `${p.cliente_nome} · ${p.cliente_end}` });
      }
      const pronto = it.etapa === 'recebido' || (it.interno && it.etapa === 'pronto');
      if (pronto) out.push({ chave: `entrega:${it.id}`, tipo: 'entrega', em: new Date(it.etapa_em).getTime(), pedidoId: p.id, persistente: false,
        titulo: `Nova entrega · Pedido ${p.numero}`, texto: `${p.cliente_nome} · ${p.cliente_end}` });
    }
    // coletas para conferir e entregas ao cliente na loja: para o funcionário da loja
    if (eu.papel === 'func' && p.loja_id === eu.loja_id) {
      if (it.etapa === 'retirada') out.push({ chave: `coleta:${it.id}`, tipo: 'retirada', em: new Date(it.criado_em).getTime(), pedidoId: p.id, persistente: false,
        titulo: `Conferir coleta · Pedido ${p.numero}`, texto: `${nomeCurto(dados, it)} · ${p.cliente_nome} · tirar as fotos e confirmar` });
      const pronto = it.etapa === 'recebido' || (it.interno && it.etapa === 'pronto');
      if (pronto && p.logistica === 'loja') out.push({ chave: `entrega:${it.id}`, tipo: 'entrega', em: new Date(it.etapa_em).getTime(), pedidoId: p.id, persistente: false,
        titulo: `Pronto para entregar · Pedido ${p.numero}`, texto: `${nomeCurto(dados, it)} · ${p.cliente_nome}` });
    }
    // problema na volta ou na entrega: para o vendedor do pedido e o responsável da loja (menos para quem registrou)
    if ((eu.papel === 'vend' && p.vendedor_id === eu.id) || (eu.papel === 'resp' && p.loja_id === eu.loja_id)) {
      for (const o of (dados.ocorrencias ?? []).filter(o => o.item_id === it.id && o.por_id !== eu.id)) {
        const naEntrega = o.momento === 'entrega';
        out.push({ chave: `problema:${o.id}`, tipo: 'problema', em: new Date(o.criado_em).getTime(), pedidoId: p.id, persistente: false,
          titulo: `${o.recusado ? 'Cliente não aceitou' : naEntrega ? 'Problema na entrega' : 'Problema na lavagem'}: ${nomeCurto(dados, it)}`,
          texto: `Pedido ${p.numero} · ${p.cliente_nome} · ${o.problemas.join(', ')} · por ${o.por_nome}` });
      }
    }
    // atrasos: para administrador e responsável da loja
    if (eu.papel === 'admin' || (eu.papel === 'resp' && p.loja_id === eu.loja_id)) {
      const info = infoItem(it, p, evs, dados.followups.filter(f => f.item_id === it.id), eu, agora);
      if (info.atrasado) out.push({ chave: `atraso:${it.id}`, tipo: 'atrasado', em: info.prazo!, pedidoId: p.id, persistente: true,
        titulo: `Atrasado: ${nomeCurto(dados, it)}`, texto: `Pedido ${p.numero} · ${p.cliente_nome} · ${it.prestador}${eu.papel === 'admin' ? ' · ' + loja(p.loja_id) : ''} · ${info.diasAtraso} d` });
    }
  }
  // cadastros pendentes: administrador e responsável da loja
  if (eu.papel === 'admin' || eu.papel === 'resp') {
    for (const u of dados.perfis.filter(x => x.status === 'pendente' && (eu.papel === 'admin' || (x.loja_id === eu.loja_id && x.papel !== 'resp')))) {
      out.push({ chave: `cadastro:${u.id}`, tipo: 'cadastro', em: new Date(u.criado_em).getTime(), persistente: false,
        titulo: 'Cadastro pendente', texto: `${u.nome} quer acesso como ${PAPEIS[u.papel]}${u.loja_id ? ' · ' + loja(u.loja_id) : ''}` });
    }
  }
  return out.sort((a, b) => b.em - a.em);
}

/** Um aviso é novo se não foi lido e tem até 7 dias (os mais antigos ficam só no histórico). */
export const ehNovo = (a: Aviso, lidos: string[], agora = Date.now()) => !a.persistente && !lidos.includes(a.chave) && a.em > agora - 7 * 86_400_000;
export const naoLidos = (avisos: Aviso[], lidos: string[], agora = Date.now()) => avisos.filter(a => ehNovo(a, lidos, agora)).length;
