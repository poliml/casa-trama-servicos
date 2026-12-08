// Períodos de data usados nos filtros (Pedidos e Painel).
import { DIA, fimDoDia, fmtDia, hojeISO } from './regras';

export type Periodo = 'tudo' | 'hoje' | '7d' | '30d' | 'mes' | 'outro';
export const PERIODOS: { v: Periodo; t: string }[] = [{ v: 'tudo', t: 'Tudo' }, { v: 'hoje', t: 'Hoje' }, { v: '7d', t: '7 dias' }, { v: '30d', t: '30 dias' }, { v: 'mes', t: 'Este mês' }, { v: 'outro', t: 'Escolher datas' }];

/** Início do dia local de uma data AAAA-MM-DD. */
export const inicioDoDia = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };

/** Intervalo [de, até] em AAAA-MM-DD; null quando não há limite. */
export function intervalo(periodo: Periodo, de: string, ate: string, agora = Date.now()): [string | null, string | null] {
  const hoje = hojeISO(agora);
  if (periodo === 'hoje') return [hoje, hoje];
  if (periodo === '7d') return [hojeISO(agora - 6 * DIA), hoje];
  if (periodo === '30d') return [hojeISO(agora - 29 * DIA), hoje];
  if (periodo === 'mes') return [hoje.slice(0, 8) + '01', hoje];
  if (periodo === 'outro') return [de || null, ate || null];
  return [null, null];
}

/** Testa se um instante cai dentro do intervalo (limites inclusivos, dias inteiros). */
export const dentro = (t: number | string, ini: string | null, fim: string | null) => {
  const n = typeof t === 'number' ? t : new Date(t).getTime();
  return (!ini || n >= inicioDoDia(ini)) && (!fim || n <= fimDoDia(fim));
};

const somaDias = (iso: string, dias: number) => { const [y, m, d] = iso.split('-').map(Number); return hojeISO(new Date(y, m - 1, d + dias, 12).getTime()); };

/** Período do mesmo tamanho logo antes (ex.: 30 dias contra os 30 anteriores). Só existe com as duas datas. */
export function anterior(ini: string | null, fim: string | null): [string, string] | null {
  if (!ini || !fim || fim < ini) return null;
  const dias = Math.round((inicioDoDia(fim) - inicioDoDia(ini)) / DIA) + 1;
  return [somaDias(ini, -dias), somaDias(ini, -1)];
}

export const textoPeriodo = (ini: string | null, fim: string | null) =>
  ini && fim ? (ini === fim ? fmtDia(ini) : `${fmtDia(ini)} a ${fmtDia(fim)}`) : ini ? `a partir de ${fmtDia(ini)}` : fim ? `até ${fmtDia(fim)}` : 'todo o período';
