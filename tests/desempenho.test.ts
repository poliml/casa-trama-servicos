import { describe, expect, it } from 'vitest';
import { desempenho, indicadores } from '../src/domain/indicadores';
import { anterior, dentro, intervalo } from '../src/domain/periodo';
import { DIA } from '../src/domain/regras';
import { dadosVazios, type Dados, type Evento, type Item, type Pedido, type Perfil } from '../src/domain/tipos';

const agora = new Date('2026-12-07T12:00:00').getTime();
const t = (diasAtras: number) => new Date(agora - diasAtras * DIA).toISOString();
const vend = (id: string, nome: string, loja: string): Perfil => ({ id, nome, email: '', papel: 'vend', loja_id: loja, status: 'ativo', criado_em: t(200) });
const ped = (id: string, vendedor: string, loja: string, diasAtras: number): Pedido => ({ id, numero: id, loja_id: loja, vendedor_id: vendedor, cliente_nome: 'Cliente', cliente_tel: '', cliente_end: '', logistica: 'loja', criado_em: t(diasAtras) });
const item = (id: string, pedido: string, etapa: Item['etapa'], criado: number): Item => ({ id, pedido_id: pedido, servico_id: 'tl', tipo: '', lacre: '', descricao: 'Tapete', empresa_id: null, prestador: 'Aurora', interno: false, prazo_dias: 10, prazo_uteis: false, etapa, etapa_em: t(1), criado_em: t(criado) });
const ev = (item_id: string, etapa: Item['etapa'], diasAtras: number): Evento => ({ id: `${item_id}-${etapa}`, item_id, etapa, em: t(diasAtras), por_nome: 'X', por_id: null });

function dados(): Dados {
  const d = dadosVazios();
  d.lojas = [{ id: 'centro', nome: 'Centro', curto: 'Centro' }, { id: 'sul', nome: 'Sul', curto: 'Sul' }];
  d.perfis = [vend('ana', 'Ana', 'centro'), vend('bia', 'Bia', 'sul')];
  d.servicos = [{ id: 'tl', nome: 'Lavagem de tapete', categoria: 'tapete' }];
  // Ana: 2 pedidos neste mês (um item pronto no prazo, um cancelado) e 1 no período anterior
  d.pedidos = [ped('a1', 'ana', 'centro', 5), ped('a2', 'ana', 'centro', 3), ped('a0', 'ana', 'centro', 40), ped('b1', 'bia', 'sul', 20)];
  d.itens = [item('i1', 'a1', 'recebido', 5), item('i2', 'a2', 'cancelado', 3), item('i0', 'a0', 'entregue', 40), item('ib', 'b1', 'servico', 20)];
  d.eventos = [
    ev('i1', 'enviado', 5), ev('i1', 'recebido', 1),           // 4 dias, no prazo
    ev('i2', 'cancelado', 2),
    ev('i0', 'enviado', 40), ev('i0', 'recebido', 35), ev('i0', 'entregue', 34),
    ev('ib', 'enviado', 20),                                     // prazo venceu há 10 dias, sem follow-up
  ];
  return d;
}

describe('período', () => {
  it('30 dias e o período anterior do mesmo tamanho', () => {
    const [ini, fim] = intervalo('30d', '', '', agora);
    expect([ini, fim]).toEqual(['2026-11-08', '2026-12-07']);
    expect(anterior(ini, fim)).toEqual(['2026-10-09', '2026-11-07']);
    expect(anterior(null, fim)).toBeNull();
    expect(dentro(t(29), ini, fim)).toBe(true);
    expect(dentro(t(31), ini, fim)).toBe(false);
  });
});

describe('desempenho por loja e vendedor', () => {
  const d = dados();
  const [ini, fim] = intervalo('30d', '', '', agora);
  const ant = anterior(ini, fim);
  it('conta volume pela data do pedido e prazo pela conclusão', () => {
    const porVend = desempenho(d, d.pedidos, 'vendedor', ini, fim, ant, agora);
    const ana = porVend.find(l => l.chave === 'ana')!;
    expect(ana.loja).toBe('Centro');
    expect(ana.atual).toMatchObject({ pedidos: 2, itens: 2, cancelados: 1, concluidos: 1, noPrazo: 100, atrasos: 0 });
    expect(ana.atual.tempoMedio).toBeCloseTo(4);
    expect(ana.atual.servicos).toEqual([{ nome: 'Lavagem de tapete', n: 2 }]);
    expect(ana.anterior).toMatchObject({ pedidos: 1, itens: 1, concluidos: 1 });
    const bia = porVend.find(l => l.chave === 'bia')!;
    expect(bia.atual).toMatchObject({ pedidos: 1, atrasos: 1, atrasosComFollowup: 0, atrasadosAgora: 1 });
  });
  it('agrupa por loja e deixa de fora quem não teve movimento', () => {
    const porLoja = desempenho(d, d.pedidos, 'loja', ini, fim, ant, agora);
    expect(porLoja.map(l => l.nome)).toEqual(['Centro', 'Sul']);
    const hoje = desempenho(d, d.pedidos, 'vendedor', '2026-12-07', '2026-12-07', null, agora);
    expect(hoje.map(l => l.nome)).toEqual(['Bia']); // só o atraso que continua aberto
  });
  it('os cartões do topo usam só os itens concluídos no período', () => {
    expect(indicadores(d, d.pedidos, agora, ini, fim).concluidos).toBe(1);
    expect(indicadores(d, d.pedidos, agora).concluidos).toBe(2);
  });
});
