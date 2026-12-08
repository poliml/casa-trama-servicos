// Indicadores de qualidade do serviço para o painel do administrador.
// O atraso é sempre medido pelo prazo original: prorrogações combinadas em
// follow-up aparecem no item, mas não mudam estes números.
import { dentro } from './periodo';
import { DIA, infoItem, nomeCurto, type InfoItem } from './regras';
import type { Dados, Item, Pedido } from './tipos';

export interface Linha { item: Item; pedido: Pedido; info: InfoItem }

export function linhas(dados: Dados, pedidos: Pedido[], agora = Date.now()): Linha[] {
  const ped = new Set(pedidos.map(p => p.id));
  return dados.itens
    .filter(it => ped.has(it.pedido_id))
    .map(item => {
      const pedido = pedidos.find(p => p.id === item.pedido_id)!;
      const info = infoItem(item, pedido, dados.eventos.filter(e => e.item_id === item.id), dados.followups.filter(f => f.item_id === item.id), null, agora);
      return { item, pedido, info };
    });
}

const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const fmt1 = (n: number | null) => (n == null ? '—' : n.toFixed(1).replace('.', ','));
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '—');

interface Grupo { nome: string; concluidos: number; tempoMedio: string; noPrazo: string; atrasadosAgora: number }

function agrupa(ls: Linha[], chave: (l: Linha) => string): Grupo[] {
  const nomes = [...new Set(ls.map(chave))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return nomes.map(nome => {
    const g = ls.filter(l => chave(l) === nome);
    const c = g.filter(l => l.info.concluidoEm != null && l.info.inicio != null);
    const tempos = c.map(l => (l.info.concluidoEm! - l.info.inicio!) / DIA);
    return {
      nome,
      concluidos: c.length,
      tempoMedio: fmt1(media(tempos)),
      noPrazo: pct(c.filter(l => l.info.concluidoEm! <= l.info.prazo!).length, c.length),
      atrasadosAgora: g.filter(l => l.info.atrasado).length,
    };
  });
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** ini/fim (AAAA-MM-DD) limitam os concluídos pela data de conclusão e os motivos pela data do follow-up. */
export function indicadores(dados: Dados, pedidos: Pedido[], agora = Date.now(), ini: string | null = null, fim: string | null = null) {
  const ls = linhas(dados, pedidos, agora).filter(l => l.item.etapa !== 'cancelado');
  const concluidos = ls.filter(l => l.info.concluidoEm != null && l.info.inicio != null && dentro(l.info.concluidoEm, ini, fim));
  const tempos = concluidos.map(l => (l.info.concluidoEm! - l.info.inicio!) / DIA);
  const noPrazo = concluidos.filter(l => l.info.concluidoEm! <= l.info.prazo!).length;
  const andamento = ls.filter(l => l.info.concluidoEm == null && l.item.etapa !== 'entregue');
  const atrasados = ls.filter(l => l.info.atrasado).sort((a, b) => b.info.diasAtraso - a.info.diasAtraso);

  // mês a mês, pela data de conclusão (últimos 6 meses com dados)
  const porMes = new Map<string, Linha[]>();
  for (const l of concluidos) {
    const d = new Date(l.info.concluidoEm!);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    porMes.set(k, [...(porMes.get(k) ?? []), l]);
  }
  const chaves = [...porMes.keys()].sort().reverse().slice(0, 6);
  const mediasMes = chaves.map(k => media(porMes.get(k)!.map(l => (l.info.concluidoEm! - l.info.inicio!) / DIA))!);
  const maior = Math.max(1, ...mediasMes);
  const meses = chaves.map((k, i) => {
    const g = porMes.get(k)!;
    return {
      chave: k,
      rotulo: `${MESES[Number(k.slice(5)) - 1]}/${k.slice(2, 4)}`,
      concluidos: g.length,
      tempoMedio: fmt1(mediasMes[i]),
      noPrazo: pct(g.filter(l => l.info.concluidoEm! <= l.info.prazo!).length, g.length),
      largura: Math.round((100 * mediasMes[i]) / maior),
      acimaDoPrazo: g.some(l => l.info.concluidoEm! > l.info.prazo!) && g.filter(l => l.info.concluidoEm! <= l.info.prazo!).length / g.length < 0.8,
    };
  });

  // motivos registrados nos follow-ups dos itens visíveis
  const ids = new Set(ls.map(l => l.item.id));
  const contagem = new Map<string, number>();
  dados.followups.filter(f => ids.has(f.item_id) && dentro(`${f.data}T12:00:00`, ini, fim)).forEach(f => contagem.set(f.motivo, (contagem.get(f.motivo) ?? 0) + 1));
  const maxMotivo = Math.max(1, ...contagem.values());
  const motivos = [...contagem.entries()].sort((a, b) => b[1] - a[1]).map(([motivo, n]) => ({ motivo, n, largura: Math.round((100 * n) / maxMotivo) }));

  const vendedor = (l: Linha) => dados.perfis.find(p => p.id === l.pedido.vendedor_id)?.nome ?? 'Sem vendedor';
  const loja = (l: Linha) => dados.lojas.find(x => x.id === l.pedido.loja_id)?.curto ?? l.pedido.loja_id;

  return {
    tempoMedio: fmt1(media(tempos)),
    noPrazo: pct(noPrazo, concluidos.length),
    concluidos: concluidos.length,
    emAndamento: andamento.length,
    atrasados,
    semFollowup: atrasados.filter(l => !dados.followups.some(f => f.item_id === l.item.id)),
    meses,
    motivos,
    porLoja: agrupa(ls, loja),
    porVendedor: agrupa(ls, vendedor),
    porEmpresa: agrupa(ls, l => l.item.prestador),
    nome: (l: Linha) => nomeCurto(dados, l.item),
  };
}

// ---------------------------------------------------------------------------
// Desempenho por loja e por vendedor num período.
// Volume (pedidos, itens, cancelados, serviços) conta pela data de cadastro do pedido;
// tempo e prazo, pela data em que o item voltou pronto; atrasos, pelo dia em que o prazo venceu.

export interface Numeros {
  pedidos: number;
  itens: number;
  cancelados: number;
  servicos: { nome: string; n: number }[];
  concluidos: number;
  tempoMedio: number | null;   // dias
  noPrazo: number | null;      // 0 a 100
  atrasos: number;             // itens cujo prazo venceu no período sem estarem prontos
  atrasosComFollowup: number;
  atrasadosAgora: number;
}

export interface LinhaDesempenho { chave: string; nome: string; loja?: string; atual: Numeros; anterior: Numeros | null }

function numeros(dados: Dados, ls: Linha[], ini: string | null, fim: string | null): Numeros {
  const criados = ls.filter(l => dentro(l.pedido.criado_em, ini, fim));
  const validos = ls.filter(l => l.item.etapa !== 'cancelado');
  const concl = validos.filter(l => l.info.concluidoEm != null && l.info.inicio != null && dentro(l.info.concluidoEm, ini, fim));
  const tempos = concl.map(l => (l.info.concluidoEm! - l.info.inicio!) / DIA);
  const atrasos = validos.filter(l => l.info.prazo != null && dentro(l.info.prazo, ini, fim) && (l.info.concluidoEm == null ? l.info.atrasado : l.info.concluidoEm > l.info.prazo));
  const porServico = new Map<string, number>();
  for (const l of criados) {
    const nome = dados.servicos.find(s => s.id === l.item.servico_id)?.nome ?? 'Outro';
    porServico.set(nome, (porServico.get(nome) ?? 0) + 1);
  }
  return {
    pedidos: new Set(criados.map(l => l.pedido.id)).size,
    itens: criados.length,
    cancelados: criados.filter(l => l.item.etapa === 'cancelado').length,
    servicos: [...porServico.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).map(([nome, n]) => ({ nome, n })),
    concluidos: concl.length,
    tempoMedio: media(tempos),
    noPrazo: concl.length ? Math.round((100 * concl.filter(l => l.info.concluidoEm! <= l.info.prazo!).length) / concl.length) : null,
    atrasos: atrasos.length,
    atrasosComFollowup: atrasos.filter(l => dados.followups.some(f => f.item_id === l.item.id)).length,
    atrasadosAgora: validos.filter(l => l.info.atrasado).length,
  };
}

/**
 * Uma linha por loja ou por vendedor, com os números do período e do período anterior
 * (quando há um). Quem não teve nenhum movimento em nenhum dos dois períodos fica de fora.
 */
export function desempenho(dados: Dados, pedidos: Pedido[], por: 'loja' | 'vendedor', ini: string | null, fim: string | null,
  ant: [string, string] | null, agora = Date.now()): LinhaDesempenho[] {
  const ls = linhas(dados, pedidos, agora);
  const chave = (l: Linha) => (por === 'loja' ? l.pedido.loja_id : l.pedido.vendedor_id);
  const grupos = new Map<string, Linha[]>();
  for (const l of ls) grupos.set(chave(l), [...(grupos.get(chave(l)) ?? []), l]);
  const nomeLoja = (id: string) => dados.lojas.find(x => x.id === id)?.curto ?? id;
  const mexeu = (n: Numeros) => n.itens + n.concluidos + n.atrasos + n.atrasadosAgora > 0;
  return [...grupos.entries()]
    .map(([k, g]) => {
      const perfil = dados.perfis.find(p => p.id === k);
      return {
        chave: k,
        nome: por === 'loja' ? nomeLoja(k) : perfil?.nome ?? 'Sem vendedor',
        loja: por === 'vendedor' ? nomeLoja(perfil?.loja_id ?? g[0].pedido.loja_id) : undefined,
        atual: numeros(dados, g, ini, fim),
        anterior: ant ? numeros(dados, g, ant[0], ant[1]) : null,
      };
    })
    .filter(x => mexeu(x.atual) || (x.anterior && mexeu(x.anterior)))
    .sort((a, b) => b.atual.itens - a.atual.itens || a.nome.localeCompare(b.nome, 'pt-BR'));
}
