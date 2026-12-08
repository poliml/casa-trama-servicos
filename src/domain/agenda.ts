// Agenda dos carros: quanto tempo cada turno já usa, se uma visita nova cabe e
// em que ordem fazer as paradas (saindo da base e voltando para ela).
//
// O tempo de estrada é estimado pela distância em linha reta entre os pontos,
// corrigida para ruas (FATOR_RUA), na velocidade média da configuração.
// A conta de "cabe ou não cabe" (tempoTurno) é a mesma que o banco faz em
// reservar_visita (migração 0005): vizinho mais próximo, na ordem dos ids.
// Se mudar uma, mude a outra.
import type { Carro, ConfigLogistica, Dados, TipoVisita, Turno, Visita } from './tipos';

export const FATOR_RUA = 1.4;
/** Perna sem coordenadas (endereço não achado no mapa): tempo fixo de estrada. */
export const PERNA_SEM_MAPA = 25;

export const CONFIG_PADRAO: ConfigLogistica = {
  base_end: '', base_lat: null, base_lng: null, min_coleta: 20, min_entrega: 20, min_home_test: 60, velocidade_kmh: 25, inicio_manha: '08:00', inicio_tarde: '13:30',
};

export interface Ponto { lat: number | null; lng: number | null }

export function distanciaKm(a: Ponto, b: Ponto): number | null {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Minutos de estrada entre dois pontos. */
export function perna(a: Ponto, b: Ponto, cfg: ConfigLogistica): number {
  const km = distanciaKm(a, b);
  return km == null ? PERNA_SEM_MAPA : (km * FATOR_RUA / cfg.velocidade_kmh) * 60;
}

export const duracaoDo = (tipo: TipoVisita, cfg: ConfigLogistica) =>
  tipo === 'coleta' ? cfg.min_coleta : tipo === 'entrega' ? cfg.min_entrega : cfg.min_home_test;

export const capacidade = (c: Carro, t: Turno) => (t === 'manha' ? c.min_manha : c.min_tarde);
export const base = (cfg: ConfigLogistica): Ponto => ({ lat: cfg.base_lat, lng: cfg.base_lng });
/** Visitas que ocupam o carro (as canceladas devolvem a vaga). */
export const ocupa = (v: Visita) => v.situacao !== 'cancelada';

type Parada = Ponto & { duracao_min: number };

/** Tempo do turno pelo vizinho mais próximo, como o banco calcula. */
export function tempoTurno(paradas: Parada[], cfg: ConfigLogistica): number {
  if (!paradas.length) return 0;
  const usado = paradas.map(() => false);
  let atual: Ponto = base(cfg), total = 0;
  for (let k = 0; k < paradas.length; k++) {
    let melhor = -1, menor = 0;
    paradas.forEach((p, i) => {
      if (usado[i]) return;
      const d = perna(atual, p, cfg);
      if (melhor < 0 || d < menor) { melhor = i; menor = d; }
    });
    usado[melhor] = true;
    total += menor + paradas[melhor].duracao_min;
    atual = paradas[melhor];
  }
  return total + perna(atual, base(cfg), cfg);
}

export const visitasDoTurno = (dados: Dados, carroId: string, data: string, turno: Turno) =>
  dados.visitas.filter(v => v.carro_id === carroId && v.data === data && v.turno === turno && ocupa(v))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

export interface Vaga { carro: Carro; usado: number; comNova: number; cap: number; cabe: boolean }

/** Como fica cada carro no turno se a visita nova entrar. Sem visita nova, mostra só o uso atual. */
export function vagas(dados: Dados, data: string, turno: Turno, nova?: Parada): Vaga[] {
  const cfg = dados.logistica ?? CONFIG_PADRAO;
  return dados.carros.filter(c => c.ativo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || (a.id < b.id ? -1 : 1)).map(carro => {
    const vs = visitasDoTurno(dados, carro.id, data, turno);
    const usado = tempoTurno(vs, cfg);
    const comNova = nova ? tempoTurno([...vs, nova], cfg) : usado;
    const cap = capacidade(carro, turno);
    return { carro, usado, comNova, cap, cabe: comNova <= cap };
  });
}

/** Carro que recebe a visita: o que fica menos cheio entre os que têm tempo. Com encaixe, o menos cheio de todos. */
export function escolherCarro(vs: Vaga[], encaixe = false): Vaga | null {
  let melhor: Vaga | null = null;
  for (const v of vs) {
    if (!v.cabe && !encaixe) continue;
    if (!melhor || v.comNova / v.cap < melhor.comNova / melhor.cap) melhor = v;
  }
  return melhor;
}

// ---------- rota do dia ----------

export interface Rota {
  paradas: Visita[];
  chegadas: number[];     // minutos depois da saída da base
  estrada: number;        // minutos de estrada, ida e volta
  servico: number;        // minutos nas visitas
  total: number;
  semMapa: number;        // paradas sem coordenadas (estimadas)
}

const custo = (ordem: Parada[], cfg: ConfigLogistica) => {
  let atual: Ponto = base(cfg), t = 0;
  for (const p of ordem) { t += perna(atual, p, cfg); atual = p; }
  return t + perna(atual, base(cfg), cfg);
};

/** Ordem das paradas com menos estrada: vizinho mais próximo e depois trocas 2-opt. */
export function montarRota(visitas: Visita[], cfg: ConfigLogistica): Rota {
  const vs = [...visitas].filter(ocupa).sort((a, b) => (a.id < b.id ? -1 : 1));
  // vizinho mais próximo
  let ordem: Visita[] = [];
  const resto = [...vs];
  let atual: Ponto = base(cfg);
  while (resto.length) {
    let i = 0;
    resto.forEach((p, j) => { if (perna(atual, p, cfg) < perna(atual, resto[i], cfg)) i = j; });
    atual = resto[i];
    ordem.push(resto.splice(i, 1)[0]);
  }
  // 2-opt: inverte trechos enquanto encurtar o caminho
  let melhorou = ordem.length > 2;
  while (melhorou) {
    melhorou = false;
    for (let i = 0; i < ordem.length - 1; i++) for (let j = i + 1; j < ordem.length; j++) {
      const nova = [...ordem.slice(0, i), ...ordem.slice(i, j + 1).reverse(), ...ordem.slice(j + 1)];
      if (custo(nova, cfg) + 0.01 < custo(ordem, cfg)) { ordem = nova; melhorou = true; }
    }
  }
  const chegadas: number[] = [];
  let t = 0, estrada = 0;
  atual = base(cfg);
  for (const p of ordem) { const d = perna(atual, p, cfg); estrada += d; t += d; chegadas.push(t); t += p.duracao_min; atual = p; }
  if (ordem.length) estrada += perna(atual, base(cfg), cfg);
  const servico = ordem.reduce((s, p) => s + p.duracao_min, 0);
  return { paradas: ordem, chegadas, estrada, servico, total: estrada + servico, semMapa: ordem.filter(p => p.lat == null || p.lng == null).length };
}

/** "08:00" + 95 min → "09:35" */
export function horario(inicio: string, minutos: number) {
  const [h, m] = inicio.split(':').map(Number);
  const t = Math.round(h * 60 + m + minutos);
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export const fmtMin = (m: number) => {
  const t = Math.round(m);
  return t < 60 ? `${t} min` : `${Math.floor(t / 60)}h${String(t % 60).padStart(2, '0')}`;
};

const coord = (p: Ponto) => `${p.lat},${p.lng}`;
const temCoord = (p: Ponto) => p.lat != null && p.lng != null;

/**
 * Rota inteira no Google Maps, saindo da base e voltando. O Maps aceita poucas
 * paradas pelo link (cerca de 9 no celular): com mais, o link leva as primeiras.
 */
export function linkGoogleMaps(rota: Rota, cfg: ConfigLogistica): string | null {
  const pontos = rota.paradas.map(p => (temCoord(p) ? coord(p) : p.endereco));
  if (!pontos.length) return null;
  const origem = temCoord(base(cfg)) ? coord(base(cfg)) : cfg.base_end;
  const q = new URLSearchParams({ api: '1', travelmode: 'driving', destination: origem || pontos[pontos.length - 1] });
  if (origem) q.set('origin', origem);
  q.set('waypoints', (origem ? pontos : pontos.slice(0, -1)).slice(0, 9).join('|'));
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

export const linkWaze = (p: Visita) =>
  temCoord(p) ? `https://waze.com/ul?ll=${coord(p)}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(p.endereco)}&navigate=yes`;
