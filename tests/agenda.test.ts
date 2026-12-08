import { describe, expect, it } from 'vitest';
import { CONFIG_PADRAO, escolherCarro, horario, linkGoogleMaps, montarRota, perna, PERNA_SEM_MAPA, tempoTurno, vagas } from '../src/domain/agenda';
import { aplicar } from '../src/data/ops';
import { dadosVazios, type Carro, type Dados, type Visita } from '../src/domain/tipos';

const cfg = { ...CONFIG_PADRAO, base_lat: -23.55, base_lng: -46.63, velocidade_kmh: 30 };
// pontos a leste da base, em linha: 1 grau de longitude aqui ≈ 102 km
const leste = (km: number) => ({ lat: -23.55, lng: -46.63 + km / 102 });
const carro = (id: string, nome: string, min = 240): Carro => ({ id, nome, motorista_id: null, min_manha: min, min_tarde: min, ativo: true });
let n = 0;
const visita = (extra: Partial<Visita> = {}): Visita => ({
  id: `v${String(++n).padStart(3, '0')}`, tipo: 'coleta', pedido_id: null, loja_id: 'centro', cliente_nome: 'Cliente', cliente_tel: '', endereco: 'Rua', lat: null, lng: null,
  data: '2026-12-10', turno: 'manha', carro_id: 'c1', duracao_min: 20, situacao: 'marcada', obs: '', encaixe_motivo: null, criado_por: null, criado_por_nome: '', criado_em: '', ...extra,
});
const dados = (vs: Visita[], carros = [carro('c1', 'Carro 1'), carro('c2', 'Carro 2')]): Dados => ({ ...dadosVazios(), carros, visitas: vs, logistica: cfg });

describe('tempo de estrada', () => {
  it('usa distância × 1,4 na velocidade média, e 25 min sem mapa', () => {
    expect(perna(leste(0), leste(10), cfg)).toBeCloseTo(10 * 1.4 / 30 * 60, 0); // 28 min
    expect(perna(leste(0), { lat: null, lng: null }, cfg)).toBe(PERNA_SEM_MAPA);
  });
  it('turno = visitas + ida e volta à base', () => {
    const t = tempoTurno([{ ...leste(10), duracao_min: 60 }], cfg);
    expect(t).toBeCloseTo(60 + 2 * 28, 0);
    expect(tempoTurno([], cfg)).toBe(0);
  });
});

describe('vagas e escolha do carro', () => {
  it('vai para o carro mais livre e recusa quando nenhum cabe', () => {
    const d = dados([visita({ ...leste(5), duracao_min: 100 })]);
    const nova = { ...leste(5), duracao_min: 60 };
    expect(escolherCarro(vagas(d, '2026-12-10', 'manha', nova))!.carro.id).toBe('c2');
    const cheio = dados([visita({ ...leste(5), duracao_min: 200 }), visita({ ...leste(5), duracao_min: 200, carro_id: 'c2' })]);
    const vs = vagas(cheio, '2026-12-10', 'manha', nova);
    expect(vs.every(v => !v.cabe)).toBe(true);
    expect(escolherCarro(vs)).toBeNull();
    expect(escolherCarro(vs, true)).not.toBeNull(); // encaixe
  });
  it('visita cancelada devolve a vaga e outro turno é separado', () => {
    const v = visita({ ...leste(5), duracao_min: 200 });
    let d = dados([v], [carro('c1', 'Carro 1')]);
    expect(vagas(d, '2026-12-10', 'manha', { ...leste(5), duracao_min: 60 })[0].cabe).toBe(false);
    expect(vagas(d, '2026-12-10', 'tarde', { ...leste(5), duracao_min: 60 })[0].cabe).toBe(true);
    d = aplicar(d, { tipo: 'visita_situacao', id: v.id, situacao: 'cancelada', nota: 'desistiu', por_nome: 'Ana' });
    expect(d.visitas[0].obs).toBe('Ana: desistiu');
    expect(vagas(d, '2026-12-10', 'manha', { ...leste(5), duracao_min: 60 })[0].cabe).toBe(true);
  });
});

describe('rota de ida e volta', () => {
  it('ordena as paradas sem zigue-zague e calcula os horários', () => {
    const vs = [visita({ ...leste(15) }), visita({ ...leste(5) }), visita({ ...leste(10) })];
    const r = montarRota(vs, cfg);
    expect(r.paradas.map(p => Math.round((p.lng! + 46.63) * 102))).toEqual([5, 10, 15]);
    expect(r.estrada).toBeCloseTo(2 * 15 * 1.4 / 30 * 60, 0); // vai até 15 km e volta
    expect(horario('08:00', r.chegadas[0])).toBe('08:14');
    expect(r.total).toBeCloseTo(r.estrada + 60, 6);
  });
  it('2-opt desfaz cruzamentos que o vizinho mais próximo deixa', () => {
    const pts = [[0, 4], [1, 0], [-1.2, 0], [0.2, 8], [0, 12], [3, 6]].map(([x, y]) => visita({ lat: -23.55 + y / 111, lng: -46.63 + x / 102 }));
    const r = montarRota(pts, cfg);
    const voltaNN = tempoTurno(pts, cfg) - pts.length * 20;
    expect(r.estrada).toBeLessThanOrEqual(voltaNN + 0.001);
  });
  it('link do Google Maps sai e volta da base', () => {
    const r = montarRota([visita({ ...leste(5) })], cfg);
    const url = new URL(linkGoogleMaps(r, cfg)!);
    expect(url.searchParams.get('origin')).toBe('-23.55,-46.63');
    expect(url.searchParams.get('destination')).toBe('-23.55,-46.63');
    expect(url.searchParams.get('waypoints')).toContain('-23.55,');
  });
});
