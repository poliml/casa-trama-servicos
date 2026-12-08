import { describe, expect, it } from 'vitest';
import { CONFIG_PADRAO, escolherCarro, horario, linkGoogleMaps, montarRota, perna, tempoTurno, temposDasRegioes, vagas } from '../src/domain/agenda';
import { aplicar } from '../src/data/ops';
import { dadosVazios, type Carro, type Dados, type Regiao, type Visita } from '../src/domain/tipos';

const cfg = { ...CONFIG_PADRAO, base_end: 'Rua da Base, 100' }; // mesma região 10 min, sem região 25 min
const R: Regiao[] = [
  { id: 'centro', nome: 'Centro', min_base: 10, ativo: true },
  { id: 'norte', nome: 'Zona Norte', min_base: 25, ativo: true },
  { id: 'sul', nome: 'Zona Sul', min_base: 40, ativo: true },
];
const T = temposDasRegioes(R);
const carro = (id: string, nome: string, min = 240): Carro => ({ id, nome, motorista_id: null, min_manha: min, min_tarde: min, ativo: true });
let n = 0;
const visita = (extra: Partial<Visita> = {}): Visita => ({
  id: `v${String(++n).padStart(3, '0')}`, tipo: 'coleta', pedido_id: null, loja_id: 'centro', cliente_nome: 'Cliente', cliente_tel: '', endereco: `Rua ${n}`, regiao_id: null,
  data: '2026-12-10', turno: 'manha', carro_id: 'c1', duracao_min: 20, situacao: 'marcada', obs: '', encaixe_motivo: null, criado_por: null, criado_por_nome: '', criado_em: '', ...extra,
});
const dados = (vs: Visita[], carros = [carro('c1', 'Carro 1'), carro('c2', 'Carro 2')]): Dados => ({ ...dadosVazios(), carros, regioes: R, visitas: vs, logistica: cfg });

describe('estrada pela região', () => {
  it('base até a região, mesma região, regiões diferentes e sem região', () => {
    expect(perna('base', { regiao_id: 'sul' }, T, cfg)).toBe(40);
    expect(perna({ regiao_id: 'sul' }, { regiao_id: 'sul' }, T, cfg)).toBe(10);
    expect(perna({ regiao_id: 'centro' }, { regiao_id: 'sul' }, T, cfg)).toBe(40);
    expect(perna({ regiao_id: null }, { regiao_id: 'sul' }, T, cfg)).toBe(25);
    expect(perna('base', { regiao_id: null }, T, cfg)).toBe(25);
  });
  it('turno = visitas + ida e volta à base', () => {
    expect(tempoTurno([{ regiao_id: 'norte', duracao_min: 60 }], T, cfg)).toBe(25 + 60 + 25);
    expect(tempoTurno([{ regiao_id: 'norte', duracao_min: 60 }, { regiao_id: 'norte', duracao_min: 20 }], T, cfg)).toBe(25 + 60 + 10 + 20 + 25);
    expect(tempoTurno([], T, cfg)).toBe(0);
  });
});

describe('vagas e escolha do carro', () => {
  it('vai para o carro mais livre e recusa quando nenhum cabe', () => {
    const d = dados([visita({ regiao_id: 'centro', duracao_min: 100 })]);
    const nova = { regiao_id: 'centro', duracao_min: 60 };
    expect(escolherCarro(vagas(d, '2026-12-10', 'manha', nova))!.carro.id).toBe('c2');
    const cheio = dados([visita({ regiao_id: 'centro', duracao_min: 200 }), visita({ regiao_id: 'centro', duracao_min: 200, carro_id: 'c2' })]);
    const vs = vagas(cheio, '2026-12-10', 'manha', nova);
    expect(vs.every(v => !v.cabe)).toBe(true);
    expect(escolherCarro(vs)).toBeNull();
    expect(escolherCarro(vs, true)).not.toBeNull(); // encaixe
  });
  it('a mesma visita cabe ou não conforme a região', () => {
    const d = dados([visita({ regiao_id: 'centro', duracao_min: 150 })], [carro('c1', 'Carro 1')]);
    expect(vagas(d, '2026-12-10', 'manha', { regiao_id: 'centro', duracao_min: 60 })[0].cabe).toBe(true);   // 10+150+10+60+10 = 240
    expect(vagas(d, '2026-12-10', 'manha', { regiao_id: 'sul', duracao_min: 60 })[0].cabe).toBe(false);     // 10+150+40+60+40 = 300
  });
  it('visita cancelada devolve a vaga e outro turno é separado', () => {
    const v = visita({ regiao_id: 'centro', duracao_min: 200 });
    let d = dados([v], [carro('c1', 'Carro 1')]);
    expect(vagas(d, '2026-12-10', 'manha', { regiao_id: 'centro', duracao_min: 60 })[0].cabe).toBe(false);
    expect(vagas(d, '2026-12-10', 'tarde', { regiao_id: 'centro', duracao_min: 60 })[0].cabe).toBe(true);
    d = aplicar(d, { tipo: 'visita_situacao', id: v.id, situacao: 'cancelada', nota: 'desistiu', por_nome: 'Ana' });
    expect(d.visitas[0].obs).toBe('Ana: desistiu');
    expect(vagas(d, '2026-12-10', 'manha', { regiao_id: 'centro', duracao_min: 60 })[0].cabe).toBe(true);
  });
});

describe('rota de ida e volta', () => {
  it('agrupa a mesma região e vai da mais perto para a mais longe', () => {
    const vs = [visita({ regiao_id: 'sul' }), visita({ regiao_id: 'centro' }), visita({ regiao_id: 'sul' }), visita({ regiao_id: 'norte' }), visita({ regiao_id: 'centro' })];
    const r = montarRota(vs, R, cfg);
    expect(r.paradas.map(p => p.regiao_id)).toEqual(['centro', 'centro', 'norte', 'sul', 'sul']);
    expect(r.estrada).toBe(10 + 10 + 25 + 40 + 10 + 40); // base→centro, centro, →norte, →sul, sul, →base
    expect(horario('08:00', r.chegadas[0])).toBe('08:10');
    expect(r.total).toBe(r.estrada + 100);
    expect(r.semRegiao).toBe(0);
  });
  it('link do Google Maps sai e volta da base pelos endereços', () => {
    const r = montarRota([visita({ regiao_id: 'centro', endereco: 'Rua A, 1' })], R, cfg);
    const url = new URL(linkGoogleMaps(r, cfg)!);
    expect(url.searchParams.get('origin')).toBe('Rua da Base, 100');
    expect(url.searchParams.get('destination')).toBe('Rua da Base, 100');
    expect(url.searchParams.get('waypoints')).toBe('Rua A, 1');
  });
});
