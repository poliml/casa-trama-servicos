import { describe, expect, it } from 'vitest';
import { avisosPara, naoLidos } from '../src/domain/avisos';
import { csv, planilhaXlsx, relatorioPdf, tabelaPdf } from '../src/domain/exportar';
import { indicadores } from '../src/domain/indicadores';
import { DIA, etapaAtual, etapasDoItem, infoItem, podeFollowup, podeFotografar, lugarDoItem, somaPrazo , proximoNumeroInterno } from '../src/domain/regras';
import { aplicar } from '../src/data/ops';
import { dadosVazios, type Dados, type Evento, type Item, type Pedido, type Perfil } from '../src/domain/tipos';

const agora = new Date('2026-12-07T12:00:00').getTime(); // segunda-feira
const t = (diasAtras: number) => new Date(agora - diasAtras * DIA).toISOString();
const ana: Perfil = { id: 'u-ana', nome: 'Ana', email: '', papel: 'vend', loja_id: 'centro', status: 'ativo', criado_em: t(30) };
const joao: Perfil = { ...ana, id: 'u-joao', nome: 'João', papel: 'func' };
const admin: Perfil = { ...ana, id: 'u-adm', nome: 'Administração', papel: 'admin', loja_id: null };
const pedido: Pedido = { id: 'p1', numero: '4821', loja_id: 'centro', vendedor_id: 'u-ana', cliente_nome: 'Cliente', cliente_tel: '(00) 90000-0000', cliente_end: '', logistica: 'loja', criado_em: t(14) };
const item = (id: string, etapa: Item['etapa'], extra: Partial<Item> = {}): Item => ({ id, pedido_id: 'p1', servico_id: 'tl', tipo: 'Sintético', lacre: '0427', descricao: 'Tapete', empresa_id: 'e1', prestador: 'Lavanderia Aurora', interno: false, prazo_dias: 10, prazo_uteis: false, etapa, etapa_em: t(1), criado_em: t(14), ...extra });
const ev = (item_id: string, etapa: Item['etapa'], diasAtras: number): Evento => ({ id: `${item_id}-${etapa}`, item_id, etapa, em: t(diasAtras), por_nome: 'João', por_id: 'u-joao' });

describe('prazos', () => {
  it('soma dias úteis pulando o fim de semana', () => {
    const sexta = new Date('2026-12-04T10:00:00').getTime();
    expect(new Date(somaPrazo(sexta, 1, true)).getDay()).toBe(1);       // segunda
    expect(new Date(somaPrazo(sexta, 5, true)).getDate()).toBe(11);     // sexta seguinte
    expect(somaPrazo(sexta, 2, false)).toBe(sexta + 2 * DIA);
  });
  it('todo item começa aguardando a coleta e as etapas mudam conforme quem faz', () => {
    expect(etapasDoItem({ interno: false })).toEqual(['retirada', 'enviado', 'servico', 'pronto', 'recebido', 'entregue']);
    expect(etapasDoItem({ interno: true })).toEqual(['retirada', 'servico', 'pronto', 'entregue']);
  });
  it('etapa atual segue o horário e o cancelamento vale sempre', () => {
    expect(etapaAtual([ev('a', 'servico', 5), ev('a', 'enviado', 8)], 'enviado')).toBe('servico');
    expect(etapaAtual([ev('a', 'cancelado', 9), ev('a', 'pronto', 1)], 'pronto')).toBe('cancelado');
  });
});

describe('atraso e follow-up', () => {
  const it1 = item('i1', 'servico');
  const evs = [ev('i1', 'enviado', 13), ev('i1', 'servico', 12)];
  it('fica atrasado depois do prazo original e mostra o prazo prometido', () => {
    const info = infoItem(it1, pedido, evs, [{ id: 'f1', item_id: 'i1', data: '2026-12-05', por_nome: 'Ana', por_id: 'u-ana', motivo: 'Fila na empresa', obs: '', novo_prazo: '2026-12-10', criado_em: t(2) }], ana, agora);
    expect(info.atrasado).toBe(true);
    expect(info.diasAtraso).toBe(3);
    expect(info.novoPrazo).toBe('2026-12-10');
    expect(info.novoPrazoVencido).toBe(false);
    expect(podeFollowup(pedido, info, ana)).toBe(true);
    expect(podeFollowup(pedido, info, joao)).toBe(false);
  });
  it('equipe da loja avança; o funcionário confirma coleta e entrega, não o vendedor', () => {
    expect(infoItem(it1, pedido, evs, [], joao, agora).pode).toBe(true);
    expect(infoItem(it1, pedido, evs, [], ana, agora).pode).toBe(true);
    expect(infoItem(it1, pedido, evs, [], { ...joao, loja_id: 'jardins' }, agora).pode).toBe(false);
    const pronto = item('i2', 'recebido');
    const evsPronto = [ev('i2', 'enviado', 5), ev('i2', 'recebido', 1)];
    expect(infoItem(pronto, pedido, evsPronto, [], ana, agora).pode).toBe(false);
    expect(infoItem(pronto, pedido, evsPronto, [], ana, agora).aguardando).toBe('O funcionário marca a entrega ao cliente.');
    expect(infoItem(pronto, pedido, evsPronto, [], joao, agora).pode).toBe(true);
    const novo = item('i3', 'retirada');
    expect(infoItem(novo, pedido, [ev('i3', 'retirada', 0)], [], ana, agora).pode).toBe(false);
    const coleta = infoItem(novo, pedido, [ev('i3', 'retirada', 0)], [], joao, agora);
    expect(coleta.pode).toBe(true);
    expect(coleta.acao).toBe('Tirar fotos e confirmar coleta');
    expect(coleta.proxima).toBe('enviado');
    expect(coleta.inicio).toBeNull(); // o prazo só conta depois da coleta
  });
  it('cada item em aberto fica em um só lugar', () => {
    const lugar = (etapa: Item['etapa'], interno = false, pronto = false) => lugarDoItem({ item: { etapa, interno }, info: { pronto } });
    expect(lugar('retirada')).toBe('retirada');
    expect(lugar('enviado')).toBe('empresa');
    expect(lugar('servico')).toBe('empresa');
    expect(lugar('pronto')).toBe('empresa');
    expect(lugar('recebido', false, true)).toBe('prontos');
    expect(lugar('servico', true)).toBe('loja');
    expect(lugar('pronto', true, true)).toBe('prontos');
    expect(lugar('entregue')).toBeNull();
    expect(lugar('cancelado')).toBeNull();
  });
  it('fotos são do funcionário, não do vendedor', () => {
    expect(podeFotografar(pedido, joao)).toBe(true);
    expect(podeFotografar(pedido, ana)).toBe(false);
    expect(podeFotografar(pedido, admin)).toBe(true);
    expect(podeFotografar(pedido, { ...joao, loja_id: 'jardins' })).toBe(false);
  });
});

describe('indicadores, avisos e fila', () => {
  const d: Dados = {
    ...dadosVazios(),
    lojas: [{ id: 'centro', nome: 'Casa Trama Centro', curto: 'Centro' }],
    perfis: [ana, joao, admin, { ...joao, id: 'u-novo', nome: 'Tiago', status: 'pendente', papel: 'vend' }],
    servicos: [{ id: 'tl', nome: 'Lavagem de tapete', categoria: 'tapete' }],
    pedidos: [pedido],
    itens: [item('a', 'recebido'), item('b', 'recebido'), item('c', 'servico')],
    eventos: [ev('a', 'enviado', 40), ev('a', 'recebido', 33), ev('b', 'enviado', 40), ev('b', 'recebido', 25), ev('c', 'enviado', 13)],
    followups: [{ id: 'f', item_id: 'c', data: '2026-12-05', por_nome: 'Ana', por_id: 'u-ana', motivo: 'Falta de insumo', obs: '', novo_prazo: null, criado_em: t(2) }],
  };
  it('calcula tempo médio, prazo, atrasos e motivos pelo prazo original', () => {
    const ind = indicadores(d, d.pedidos, agora);
    expect(ind.tempoMedio).toBe('11,0');   // 7 e 15 dias
    expect(ind.noPrazo).toBe('50%');
    expect(ind.atrasados.map(l => l.item.id)).toEqual(['c']);
    expect(ind.semFollowup).toEqual([]);
    expect(ind.motivos).toEqual([{ motivo: 'Falta de insumo', n: 1, largura: 100 }]);
  });
  it('avisa o vendedor quando chega e o admin sobre atraso e cadastro', () => {
    const va = avisosPara(d, ana, agora);
    expect(va.filter(a => a.tipo === 'chegou')).toHaveLength(2);
    expect(naoLidos(va, [], agora)).toBe(0); // chegadas antigas não contam como novas
    const recente = avisosPara(aplicar(d, { tipo: 'evento', evento: ev('c', 'recebido', 1) }), ana, agora);
    expect(naoLidos(recente, [], agora)).toBe(1);
    expect(naoLidos(recente, ['chegou:c-recebido'], agora)).toBe(0);
    const ad = avisosPara(d, admin, agora);
    expect(ad.some(a => a.tipo === 'atrasado')).toBe(true);
    expect(ad.some(a => a.tipo === 'cadastro')).toBe(true);
  });
  it('aplica eventos da fila mantendo o histórico', () => {
    const d2 = aplicar(d, { tipo: 'evento', evento: ev('c', 'pronto', 0) });
    expect(d2.itens.find(i => i.id === 'c')!.etapa).toBe('pronto');
    expect(d2.eventos.filter(e => e.item_id === 'c')).toHaveLength(2);
    expect(aplicar(d2, { tipo: 'evento', evento: ev('c', 'pronto', 0) }).eventos).toHaveLength(d2.eventos.length);
  });
});

describe('exportação', () => {
  it('gera um .xlsx (zip) e um PDF válidos', () => {
    const x = planilhaXlsx([['Lacre', 'Dias'], ['0427', 3]], 'Atrasados');
    expect([x[0], x[1], x[2], x[3]]).toEqual([0x50, 0x4b, 3, 4]);
    const p = new TextDecoder('latin1').decode(tabelaPdf('Itens atrasados', 'teste', [{ nome: 'Lacre', largura: 100 }], [['0427']]));
    expect(p.startsWith('%PDF-1.4')).toBe(true);
    expect(p.trimEnd().endsWith('%%EOF')).toBe(true);
  });
});

describe('exportação com filtros', () => {
  it('CSV usa ";" e BOM, e escapa aspas', () => {
    const t = new TextDecoder('utf-8', { ignoreBOM: true }).decode(csv([['Cliente', 'Obs'], ['Ana; Maria', 'disse "oi"']]));
    expect(t.charCodeAt(0)).toBe(0xfeff);
    expect(t.slice(1)).toBe('Cliente;Obs\r\n"Ana; Maria";"disse ""oi"""\r\n');
  });
  it('planilha com título congela o cabeçalho e liga o filtro', () => {
    const x = new TextDecoder('latin1').decode(planilhaXlsx([['A', 'B'], ['x', 1]], { aba: 'Pedidos', titulo: 'Relatório', subtitulo: 'teste' }));
    expect(x).toContain('state="frozen"');
    expect(x).toContain('<autoFilter ref="A4:B5"/>');
  });
  it('PDF com muitas linhas quebra em páginas e numera', () => {
    const linhas = Array.from({ length: 80 }, (_, i) => [`${i}`, 'Tapete — sala']);
    const p = new TextDecoder('latin1').decode(relatorioPdf({ titulo: 'Relatório de pedidos', resumo: [{ rotulo: 'Itens', valor: 80 }], colunas: [{ nome: 'Nº', largura: 60 }, { nome: 'Item', largura: 200 }], linhas }));
    const total = Number(/\/Count (\d+)/.exec(p)![1]);
    expect(total).toBeGreaterThan(1);
    expect(p).toContain(`P\xe1gina ${total} de ${total}`);
    expect(p).toContain('Tapete — sala'); // 0x97 do WinAnsi
  });
});

describe('nº de referência opcional', () => {
  it('usa o primeiro nome do cliente e incrementa por nome na loja', () => {
    expect(proximoNumeroInterno('Ana Souza', [])).toBe('ana-00001');
    expect(proximoNumeroInterno('ana', ['4744', 'ana-00001', 'ANA-00009', 'bruno-00020'])).toBe('ana-00010');
    expect(proximoNumeroInterno('  Júlia Prado ', ['julia-00002'])).toBe('julia-00003');
    expect(proximoNumeroInterno('', [])).toBe('pedido-00001');
  });
});

import { faltamFotos, FOTOS_MINIMAS } from '../src/domain/regras';
describe('fotos obrigatórias na coleta', () => {
  it('pede duas fotos por item', () => {
    expect(FOTOS_MINIMAS).toBe(2);
    expect([0, 1, 2, 3].map(faltamFotos)).toEqual([2, 1, 0, 0]);
  });
});

import { problemaPossivel } from '../src/domain/regras';
describe('problema na entrega', () => {
  const mot: Perfil = { ...ana, id: 'u-mot', nome: 'Rafael', papel: 'mot' };
  const pedMot: Pedido = { ...pedido, logistica: 'motorista' };
  it('decide quem registra problema na volta e na entrega', () => {
    expect(problemaPossivel(item('a', 'recebido'), pedido, joao)).toBe('volta');
    expect(problemaPossivel(item('a', 'entregue'), pedido, joao)).toBe('entrega');
    expect(problemaPossivel(item('a', 'entregue', { interno: true }), pedido, joao)).toBe('entrega'); // reparo feito na própria loja
    expect(problemaPossivel(item('a', 'recebido'), pedMot, mot)).toBeNull();
    expect(problemaPossivel(item('a', 'entregue'), pedMot, mot)).toBe('entrega');
    expect(problemaPossivel(item('a', 'entregue'), pedido, mot)).toBeNull();      // pedido que o cliente busca na loja
    expect(problemaPossivel(item('a', 'entregue'), pedido, ana)).toBeNull();      // vendedor não registra (não tira fotos)
    expect(problemaPossivel(item('a', 'servico'), pedido, joao)).toBeNull();
  });
  it('avisa o vendedor de qualquer problema registrado, menos o que ele mesmo registrou', () => {
    const d: Dados = {
      ...dadosVazios(), perfis: [ana, joao], servicos: [{ id: 'tl', nome: 'Lavagem de tapete', categoria: 'tapete' }],
      pedidos: [pedido], itens: [item('a', 'recebido')],
      ocorrencias: [
        { id: 'o1', item_id: 'a', momento: 'entrega', recusado: true, problemas: ['Mancha ou sujeira'], obs: '', por_nome: 'João', por_id: 'u-joao', criado_em: t(0) },
        { id: 'o2', item_id: 'a', problemas: ['Mancha'], obs: '', por_nome: 'João', por_id: 'u-joao', criado_em: t(1) },
      ],
    };
    const av = avisosPara(d, ana, agora).filter(a => a.tipo === 'problema');
    expect(av.map(a => a.titulo)).toEqual(['Cliente não aceitou: Tapete #0427', 'Problema na lavagem: Tapete #0427']);
    expect(naoLidos(av, [], agora)).toBe(2);
    expect(avisosPara(d, joao, agora).some(a => a.tipo === 'problema')).toBe(false);
  });
});

import { faltaNoRelato, relatoVazio, textoRelato } from '../src/domain/relato';
describe('relato padrão do problema na entrega', () => {
  it('exige onde, o que o cliente disse e o próximo passo; tamanho é opcional', () => {
    const r = relatoVazio();
    expect(faltaNoRelato(r)).toMatch(/onde/);
    expect(faltaNoRelato({ ...r, onde: ['Franja'] })).toMatch(/cliente disse/);
    expect(faltaNoRelato({ ...r, onde: ['Franja'], cliente: 'Achou a franja torta' })).toMatch(/próximo passo/);
    const ok = { onde: ['Franja', 'Canto'], tamanho: '', cliente: ' Achou a franja torta ', passo: 'Reparo' };
    expect(faltaNoRelato(ok)).toBeNull();
    expect(textoRelato(ok)).toBe('Onde: Franja, Canto\nTamanho aproximado: não informado\nO que o cliente disse: Achou a franja torta\nPróximo passo: Reparo');
  });
});

import { linkTel } from '../src/domain/regras';
describe('ligar para o cliente', () => {
  it('monta o link com +55', () => {
    expect(linkTel('(41) 99876-5432')).toBe('tel:+5541998765432');
    expect(linkTel('(41) 3000-1010')).toBe('tel:+554130001010');
    expect(linkTel('+55 41 99876-5432')).toBe('tel:+5541998765432');
    expect(linkTel('0800 123 4567')).toBe('tel:08001234567');
    expect(linkTel('(00) 91234-5678')).toBe('tel:00912345678'); // telefones dos exemplos: inventados de propósito
  });
});

import { linkWhats, mensagemCliente } from '../src/domain/regras';
describe('WhatsApp do cliente', () => {
  it('usa o mesmo número do linkTel, sem o +', () => {
    expect(linkWhats('(41) 99876-5432')).toBe('https://wa.me/5541998765432');
    expect(linkWhats('+55 41 99876-5432')).toBe('https://wa.me/5541998765432');
    expect(linkWhats('(00) 91234-5678')).toBe('https://wa.me/00912345678');
  });
  it('leva a mensagem pronta codificada', () => {
    expect(linkWhats('41998765432', 'Olá, Maria!')).toBe('https://wa.me/5541998765432?text=Ol%C3%A1%2C%20Maria!');
  });
  it('monta a mensagem com primeiro nome, loja e pedido', () => {
    expect(mensagemCliente({ cliente: 'Maria Souza', eu: 'Ana Lima', loja: 'Casa Trama Centro', pedido: 5123 }))
      .toBe('Olá, Maria! Aqui é Ana, da Casa Trama Centro, sobre o seu pedido nº 5123.');
    expect(mensagemCliente({ cliente: 'João', loja: 'Casa Trama Jardins', assunto: 'o home test marcado para 10/12 (manhã)' }))
      .toBe('Olá, João! Aqui é da Casa Trama Jardins, sobre o home test marcado para 10/12 (manhã).');
    expect(mensagemCliente({ cliente: 'Rui', eu: 'Ana', loja: 'Casa Trama Centro', pedido: 4744, assunto: 'a coleta marcada para 10/12 (tarde)' }))
      .toBe('Olá, Rui! Aqui é Ana, da Casa Trama Centro, sobre a coleta marcada para 10/12 (tarde), pedido nº 4744.');
  });
});
