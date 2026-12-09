// Regras do processo: etapas de cada item, prazos, atrasos e quem pode fazer o quê.
// As mesmas permissões existem no banco (pode_registrar_etapa) — aqui elas só
// decidem o que a tela mostra.
import type { Dados, Etapa, Evento, Followup, Item, Oferta, Pedido, Perfil } from './tipos';
import { ACOES, ETAPAS } from './tipos';

export const DIA = 86_400_000;

export const p2 = (n: number) => String(n).padStart(2, '0');
export const fmtData = (t: number | string) => { const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`; };
export const fmtCurta = (t: number | string) => { const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`; };
export const fmtDataHora = (t: number | string) => { const d = new Date(t); return `${fmtCurta(t)} às ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
/** Data local no formato AAAA-MM-DD */
export const hojeISO = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
/** 'AAAA-MM-DD' → dd/mm/aaaa, sem o desvio de fuso do new Date() */
export const fmtDia = (iso: string) => iso.split('-').reverse().join('/');
/** fim do dia local de uma data AAAA-MM-DD */
export const fimDoDia = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 23, 59, 59, 999).getTime(); };
export const relativo = (t: number | string, agora = Date.now()) => {
  const m = Math.round((agora - new Date(t).getTime()) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h` : `${Math.round(h / 24)} d`;
};

export const prazoTexto = (dias: number, uteis: boolean) =>
  `${dias} ${uteis ? (dias === 1 ? 'dia útil' : 'dias úteis') : (dias === 1 ? 'dia' : 'dias')}`;

/** Soma o prazo a partir de um instante; em dias úteis pula sábados e domingos. */
export function somaPrazo(inicio: number, dias: number, uteis: boolean): number {
  if (!uteis) return inicio + dias * DIA;
  const d = new Date(inicio);
  let n = dias;
  while (n > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() % 6 !== 0) n--;
  }
  return d.getTime();
}

/**
 * Sequência de etapas de um item, conforme quem faz o serviço.
 * Todo item começa em "retirada" (aguardando coleta): o vendedor só cadastra e o
 * funcionário confere, tira as fotos e confirma a coleta (ou o motorista, na casa do cliente).
 */
export function etapasDoItem(item: Pick<Item, 'interno'>): Etapa[] {
  return [
    'retirada',
    ...(item.interno ? (['servico', 'pronto', 'entregue'] as const) : (['enviado', 'servico', 'pronto', 'recebido', 'entregue'] as const)),
  ];
}

/** Etapa em que o serviço conta como concluído (para prazo e indicadores). */
export const etapaConcluida = (item: Pick<Item, 'interno'>): Etapa => (item.interno ? 'pronto' : 'recebido');

/** Etapa atual a partir do histórico: a mais recente; cancelamento vale sempre. */
export function etapaAtual(eventos: Evento[], fallback: Etapa): Etapa {
  if (!eventos.length) return fallback;
  if (eventos.some(e => e.etapa === 'cancelado')) return 'cancelado';
  return [...eventos].sort((a, b) => a.em.localeCompare(b.em) || a.id.localeCompare(b.id)).at(-1)!.etapa;
}

/** Ofertas de empresas que atendem a loja para um serviço (e tipo de tapete). */
export function ofertasPara(dados: Dados, servicoId: string, tipo: string, lojaId: string) {
  const serv = dados.servicos.find(s => s.id === servicoId);
  return dados.empresas
    .filter(e => e.lojas.includes(lojaId))
    .map(e => ({
      empresa: e,
      oferta: dados.ofertas.find(o => o.empresa_id === e.id && o.servico_id === servicoId
        && (serv?.categoria !== 'tapete' || !o.tipos.length || o.tipos.includes(tipo))),
    }))
    .filter((x): x is { empresa: typeof x.empresa; oferta: Oferta } => !!x.oferta);
}

export interface InfoItem {
  etapas: Etapa[];
  indice: number;
  proxima: Etapa | null;
  inicio: number | null;     // quando o serviço começou a contar (primeira etapa depois da retirada)
  prazo: number | null;      // prazo original
  concluidoEm: number | null;
  atrasado: boolean;         // hoje, pelo prazo original
  diasAtraso: number;
  pronto: boolean;           // pronto para o cliente
  pode: boolean;             // a pessoa logada pode registrar a próxima etapa
  acao: string;
  aguardando: string;
  prazoTexto: string;
  novoPrazo: string | null;  // prazo prometido no último follow-up (AAAA-MM-DD)
  novoPrazoVencido: boolean;
}

export function infoItem(item: Item, pedido: Pedido, eventos: Evento[], followups: Followup[], eu: Perfil | null, agora = Date.now()): InfoItem {
  const evs = [...eventos].sort((a, b) => a.em.localeCompare(b.em));
  const ets = etapasDoItem(item);
  const cancelado = item.etapa === 'cancelado';
  const indice = ets.indexOf(item.etapa);
  const proxima = cancelado ? null : ets[indice + 1] ?? null;
  const ini = evs.find(e => e.etapa !== 'retirada' && e.etapa !== 'cancelado');
  const inicio = ini ? new Date(ini.em).getTime() : null;
  const prazo = inicio != null ? somaPrazo(inicio, item.prazo_dias, item.prazo_uteis) : null;
  const fim = evs.find(e => e.etapa === etapaConcluida(item));
  const concluidoEm = fim ? new Date(fim.em).getTime() : null;
  const idxConcluida = ets.indexOf(etapaConcluida(item));
  const atrasado = !cancelado && prazo != null && indice < idxConcluida && agora > prazo;
  const diasAtraso = atrasado ? Math.max(1, Math.ceil((agora - prazo!) / DIA)) : 0;
  const pronto = !cancelado && (item.etapa === 'recebido' || (item.interno && item.etapa === 'pronto'));

  let pode = false;
  if (proxima && eu && eu.status === 'ativo') {
    const r = eu.papel, mesmaLoja = pedido.loja_id === eu.loja_id;
    if (r === 'admin') pode = true;
    // coleta e entrega: funcionário ou responsável da loja (e o motorista, quando é ele quem vai ao cliente)
    else if (item.etapa === 'retirada' || proxima === 'entregue') pode = ((r === 'func' || r === 'resp') && mesmaLoja) || (r === 'mot' && pedido.logistica === 'motorista');
    else pode = r !== 'mot' && mesmaLoja;
  }
  let aguardando = '';
  if (proxima && !pode) {
    if (item.etapa === 'retirada') aguardando = pedido.logistica === 'motorista' ? 'Aguardando a retirada na casa do cliente (motorista ou funcionário confirma com fotos).' : 'Aguardando o funcionário conferir, tirar as fotos e confirmar a coleta.';
    else if (proxima === 'entregue') aguardando = pedido.logistica === 'motorista' ? 'O motorista ou o funcionário marca a entrega.' : 'O funcionário marca a entrega ao cliente.';
  }
  const comPrazo = [...followups].filter(f => f.novo_prazo).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  const novoPrazo = comPrazo.length ? comPrazo.at(-1)!.novo_prazo : null;
  return {
    etapas: ets, indice, proxima, inicio, prazo, concluidoEm, atrasado, diasAtraso, pronto, pode,
    acao: item.etapa === 'retirada' ? 'Tirar fotos e confirmar coleta' : (proxima ? ACOES[proxima] ?? ETAPAS[proxima] : ''),
    aguardando,
    prazoTexto: prazo ? `até ${fmtCurta(prazo)} (${prazoTexto(item.prazo_dias, item.prazo_uteis)})` : prazoTexto(item.prazo_dias, item.prazo_uteis),
    novoPrazo,
    novoPrazoVencido: !!novoPrazo && !concluidoEm && !cancelado && agora > fimDoDia(novoPrazo),
  };
}

/** Onde está cada item em aberto: cada um fica em exatamente um destes lugares (null = entregue ou cancelado). */
export type Lugar = 'retirada' | 'loja' | 'empresa' | 'prontos';
export function lugarDoItem(x: { item: Pick<Item, 'etapa' | 'interno'>; info: Pick<InfoItem, 'pronto'> }): Lugar | null {
  const e = x.item.etapa;
  if (e === 'entregue' || e === 'cancelado') return null;
  if (e === 'retirada') return 'retirada';
  if (x.info.pronto) return 'prontos';            // recebido na loja, ou pronto quando o serviço é da própria loja
  return x.item.interno ? 'loja' : 'empresa';     // na terceirizada inclui o pronto lá esperando a loja buscar
}

/** Quem pode cancelar um item. */
export const podeCancelar = (item: Item, pedido: Pedido, eu: Perfil | null) =>
  !!eu && !['entregue', 'cancelado'].includes(item.etapa)
  && (eu.papel === 'admin' || (eu.papel === 'resp' && eu.loja_id === pedido.loja_id) || (eu.papel === 'vend' && pedido.vendedor_id === eu.id));

/** O follow-up é do vendedor do pedido, para itens atrasados ainda não concluídos. */
export const podeFollowup = (pedido: Pedido, info: InfoItem, eu: Perfil | null) =>
  !!eu && eu.papel === 'vend' && pedido.vendedor_id === eu.id && info.atrasado;

/** Pedidos que cada papel enxerga (o banco aplica a mesma regra). */
export function pedidosVisiveis(dados: Dados, eu: Perfil): Pedido[] {
  switch (eu.papel) {
    case 'admin': return dados.pedidos;
    case 'mot': return dados.pedidos.filter(p => p.logistica === 'motorista');
    case 'vend': return dados.pedidos.filter(p => p.vendedor_id === eu.id);
    default: return dados.pedidos.filter(p => p.loja_id === eu.loja_id);
  }
}

export const tituloItem = (dados: Dados, it: Item) => {
  const s = dados.servicos.find(x => x.id === it.servico_id);
  return (s?.nome ?? 'Serviço') + (s?.categoria === 'tapete' && it.tipo ? ' ' + it.tipo.toLowerCase() : '');
};
export const nomeCurto = (dados: Dados, it: Item) => (it.lacre ? `Tapete #${it.lacre}` : tituloItem(dados, it));

/**
 * Número que o app dá a um pedido sem nº de referência (ex.: coleta pedida pelo WhatsApp):
 * primeiro nome do cliente + sequência, como ana-00001, ana-00002. A sequência conta por nome dentro da loja.
 */
export function proximoNumeroInterno(cliente: string, numerosDaLoja: string[]): string {
  const nome = (cliente.trim().split(/\s+/)[0] ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'pedido';
  const re = new RegExp(`^${nome}-(\\d+)$`, 'i');
  const max = Math.max(0, ...numerosDaLoja.map(n => re.exec(n)?.[1]).filter(Boolean).map(Number));
  return `${nome}-${String(max + 1).padStart(5, '0')}`;
}

/** Mínimo de fotos de cada item na confirmação da coleta (o "antes" da lavagem): visão geral + detalhe. */
export const FOTOS_MINIMAS = 2;
export const faltamFotos = (qtd: number) => Math.max(0, FOTOS_MINIMAS - qtd);

/** As fotos são do funcionário (e do responsável, do motorista na retirada e do administrador); o vendedor só cadastra. */
export const podeFotografar = (pedido: Pedido, eu: Perfil | null) =>
  !!eu && eu.status === 'ativo' && (eu.papel === 'admin'
    || ((eu.papel === 'func' || eu.papel === 'resp') && eu.loja_id === pedido.loja_id)
    || (eu.papel === 'mot' && pedido.logistica === 'motorista'));

/**
 * Que problema a pessoa pode registrar no item, fora das janelas de recebimento e entrega:
 * 'volta' (item da empresa já na loja: funcionário, responsável ou admin) ou
 * 'entrega' (item já entregue: também o motorista, quando é ele quem entrega). O banco aplica a mesma regra.
 */
export function problemaPossivel(item: Pick<Item, 'etapa' | 'interno'>, pedido: Pedido, eu: Perfil | null): 'volta' | 'entrega' | null {
  if (!eu || eu.status !== 'ativo') return null;
  const daLoja = eu.papel === 'admin' || ((eu.papel === 'func' || eu.papel === 'resp') && eu.loja_id === pedido.loja_id);
  if (item.etapa === 'entregue') return daLoja || (eu.papel === 'mot' && pedido.logistica === 'motorista') ? 'entrega' : null;
  if (item.etapa === 'recebido' && !item.interno) return daLoja ? 'volta' : null;
  return null;
}

/** Link de ligação: número brasileiro com DDD vira +55 (todo discador entende); começando com 0 (0800, DDD 00 dos exemplos) vai como está. */
export function linkTel(tel: string): string {
  const d = tel.replace(/\D/g, '');
  if (tel.trim().startsWith('+') || (d.startsWith('55') && d.length >= 12)) return `tel:+${d}`;
  return (d.length === 10 || d.length === 11) && !d.startsWith('0') ? `tel:+55${d}` : `tel:${d}`;
}

/** Link do WhatsApp (wa.me) com a mesma regra de número do linkTel; o texto entra já escrito, e a pessoa pode mudar antes de enviar. */
export function linkWhats(tel: string, texto?: string): string {
  const num = linkTel(tel).slice(4).replace('+', '');
  return `https://wa.me/${num}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}

/** Mensagem pronta para abrir a conversa com o cliente: quem fala, de qual loja e sobre qual pedido. */
export function mensagemCliente(o: { cliente: string; eu?: string; loja?: string; pedido?: string | number; assunto?: string }): string {
  const primeiro = (s?: string) => (s ?? '').trim().split(/\s+/)[0] ?? '';
  const cliente = primeiro(o.cliente), eu = primeiro(o.eu);
  const sobre = o.assunto ? `sobre ${o.assunto}${o.pedido ? `, pedido nº ${o.pedido}` : ''}` : o.pedido ? `sobre o seu pedido nº ${o.pedido}` : '';
  return `Olá${cliente ? `, ${cliente}` : ''}! ${eu ? `Aqui é ${eu}, da ` : 'Aqui é da '}${o.loja || 'Casa Trama'}${sobre ? `, ${sobre}` : ''}.`;
}
