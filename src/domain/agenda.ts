// Agenda dos carros: quanto tempo cada turno já usa, se uma visita nova cabe e
// em que ordem fazer as paradas (saindo da base e voltando para ela).
//
// Sem API de mapa: a estrada é estimada pela região de cada parada.
//  - base ↔ região: o tempo da base até a região (cadastrado pelo administrador);
//  - duas paradas na mesma região: min_mesma_regiao;
//  - regiões diferentes: o maior dos dois tempos até a base;
//  - parada sem região: min_sem_regiao.
// A conta de "cabe ou não cabe" (tempoTurno) é a mesma que o banco faz em
// reservar_visita (migração 0005): vizinho mais próximo, na ordem dos ids.
// Se mudar uma, mude a outra.
import type { Carro, ConfigLogistica, Dados, Regiao, TipoVisita, Turno, Visita } from './tipos';

export const CONFIG_PADRAO: ConfigLogistica = {
  base_end: '', min_coleta: 20, min_entrega: 20, min_home_test: 60, min_mesma_regiao: 10, min_sem_regiao: 25, inicio_manha: '08:00', inicio_tarde: '13:30',
};

/** Ponto da rota: uma região (null = sem região) ou a base. */
export type Ponto = { regiao_id: string | null } | 'base';
type Tempos = Map<string, number>;

export const temposDasRegioes = (regioes: Regiao[]): Tempos => new Map(regioes.map(r => [r.id, r.min_base]));

/** Minutos de estrada entre dois pontos. */
export function perna(a: Ponto, b: Ponto, t: Tempos, cfg: ConfigLogistica): number {
  if (a === 'base' && b === 'base') return 0;
  const ate = (p: { regiao_id: string | null }) => (p.regiao_id != null && t.has(p.regiao_id) ? t.get(p.regiao_id)! : null);
  if (a === 'base') return ate(b as { regiao_id: string | null }) ?? cfg.min_sem_regiao;
  if (b === 'base') return ate(a) ?? cfg.min_sem_regiao;
  const ma = ate(a), mb = ate(b);
  if (ma == null || mb == null) return cfg.min_sem_regiao;
  return a.regiao_id === b.regiao_id ? cfg.min_mesma_regiao : Math.max(ma, mb);
}

export const duracaoDo = (tipo: TipoVisita, cfg: ConfigLogistica) =>
  tipo === 'coleta' ? cfg.min_coleta : tipo === 'entrega' ? cfg.min_entrega : cfg.min_home_test;

export const capacidade = (c: Carro, t: Turno) => (t === 'manha' ? c.min_manha : c.min_tarde);
/** Visitas que ocupam o carro (as canceladas devolvem a vaga). */
export const ocupa = (v: Visita) => v.situacao !== 'cancelada';

type Parada = { regiao_id: string | null; duracao_min: number };

/** Tempo do turno pelo vizinho mais próximo, como o banco calcula. */
export function tempoTurno(paradas: Parada[], t: Tempos, cfg: ConfigLogistica): number {
  if (!paradas.length) return 0;
  const usado = paradas.map(() => false);
  let atual: Ponto = 'base', total = 0;
  for (let k = 0; k < paradas.length; k++) {
    let melhor = -1, menor = 0;
    paradas.forEach((p, i) => {
      if (usado[i]) return;
      const d = perna(atual, p, t, cfg);
      if (melhor < 0 || d < menor) { melhor = i; menor = d; }
    });
    usado[melhor] = true;
    total += menor + paradas[melhor].duracao_min;
    atual = paradas[melhor];
  }
  return total + perna(atual, 'base', t, cfg);
}

const porId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export const visitasDoTurno = (dados: Dados, carroId: string, data: string, turno: Turno) =>
  dados.visitas.filter(v => v.carro_id === carroId && v.data === data && v.turno === turno && ocupa(v)).sort(porId);

export interface Vaga { carro: Carro; usado: number; comNova: number; cap: number; cabe: boolean }

/** Como fica cada carro no turno se a visita nova entrar. Sem visita nova, mostra só o uso atual. */
export function vagas(dados: Dados, data: string, turno: Turno, nova?: Parada): Vaga[] {
  const cfg = dados.logistica ?? CONFIG_PADRAO;
  const t = temposDasRegioes(dados.regioes ?? []);
  return dados.carros.filter(c => c.ativo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || porId(a, b)).map(carro => {
    const vs = visitasDoTurno(dados, carro.id, data, turno);
    const usado = tempoTurno(vs, t, cfg);
    const comNova = nova ? tempoTurno([...vs, nova], t, cfg) : usado;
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
  semRegiao: number;      // paradas sem região (estrada estimada)
}

const custo = (ordem: Parada[], t: Tempos, cfg: ConfigLogistica) => {
  let atual: Ponto = 'base', s = 0;
  for (const p of ordem) { s += perna(atual, p, t, cfg); atual = p; }
  return s + perna(atual, 'base', t, cfg);
};

/** Ordem das paradas com menos estrada: vizinho mais próximo e depois trocas 2-opt. Paradas da mesma região ficam juntas. */
export function montarRota(visitas: Visita[], regioes: Regiao[], cfg: ConfigLogistica): Rota {
  const t = temposDasRegioes(regioes);
  const vs = [...visitas].filter(ocupa).sort(porId);
  let ordem: Visita[] = [];
  const resto = [...vs];
  let atual: Ponto = 'base';
  while (resto.length) {
    let i = 0;
    resto.forEach((p, j) => { if (perna(atual, p, t, cfg) < perna(atual, resto[i], t, cfg)) i = j; });
    atual = resto[i];
    ordem.push(resto.splice(i, 1)[0]);
  }
  let melhorou = ordem.length > 2;
  while (melhorou) {
    melhorou = false;
    for (let i = 0; i < ordem.length - 1; i++) for (let j = i + 1; j < ordem.length; j++) {
      const nova = [...ordem.slice(0, i), ...ordem.slice(i, j + 1).reverse(), ...ordem.slice(j + 1)];
      if (custo(nova, t, cfg) + 0.01 < custo(ordem, t, cfg)) { ordem = nova; melhorou = true; }
    }
  }
  const chegadas: number[] = [];
  let s = 0, estrada = 0;
  atual = 'base';
  for (const p of ordem) { const d = perna(atual, p, t, cfg); estrada += d; s += d; chegadas.push(s); s += p.duracao_min; atual = p; }
  if (ordem.length) estrada += perna(atual, 'base', t, cfg);
  const servico = ordem.reduce((x, p) => x + p.duracao_min, 0);
  return { paradas: ordem, chegadas, estrada, servico, total: estrada + servico, semRegiao: ordem.filter(p => p.regiao_id == null || !t.has(p.regiao_id)).length };
}

/** "08:00" + 95 min → "09:35" */
export function horario(inicio: string, minutos: number) {
  const [h, m] = inicio.split(':').map(Number);
  const x = Math.round(h * 60 + m + minutos);
  return `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
}

export const fmtMin = (m: number) => {
  const x = Math.round(m);
  return x < 60 ? `${x} min` : `${Math.floor(x / 60)}h${String(x % 60).padStart(2, '0')}`;
};

/**
 * Rota inteira no Google Maps pelos endereços (é só um link que abre o app do
 * Maps no celular; o nosso app não consulta nenhuma API). O Maps aceita poucas
 * paradas pelo link (cerca de 9 no celular): com mais, o link leva as primeiras.
 */
export function linkGoogleMaps(rota: Rota, cfg: ConfigLogistica): string | null {
  const pontos = rota.paradas.map(p => p.endereco);
  if (!pontos.length) return null;
  const origem = cfg.base_end.trim();
  const q = new URLSearchParams({ api: '1', travelmode: 'driving', destination: origem || pontos[pontos.length - 1] });
  if (origem) q.set('origin', origem);
  q.set('waypoints', (origem ? pontos : pontos.slice(0, -1)).slice(0, 9).join('|'));
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

export const linkWaze = (p: Visita) => `https://waze.com/ul?q=${encodeURIComponent(p.endereco)}&navigate=yes`;
