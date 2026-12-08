import { describe, expect, it } from 'vitest';
import { aplicar } from '../src/data/ops';
import { mensagensDa, naoLidas, participaVisita, respostasProntas } from '../src/domain/chat';
import { dadosVazios, type Mensagem, type Perfil, type Visita } from '../src/domain/tipos';

const pessoa = (id: string, papel: Perfil['papel'], loja_id: string | null = 'centro'): Perfil => ({ id, nome: id, email: `${id}@x`, papel, loja_id, status: 'ativo', criado_em: '' });
const visita: Visita = {
  id: 'v1', tipo: 'coleta', pedido_id: 'p1', loja_id: 'centro', cliente_nome: 'Cli', cliente_tel: '', endereco: 'Rua', regiao_id: null, data: '2026-12-10', turno: 'manha',
  carro_id: 'c1', duracao_min: 20, situacao: 'marcada', obs: '', encaixe_motivo: null, criado_por: 'ana', criado_por_nome: 'Ana', criado_em: '',
};
const base = { ...dadosVazios(), carros: [{ id: 'c1', nome: 'Carro 1', motorista_id: 'rafa', min_manha: 240, min_tarde: 240, ativo: true }], pedidos: [{ id: 'p1', vendedor_id: 'bia' }] } as never;
const msg = (id: string, autor: string, em: string): Mensagem => ({ id, visita_id: 'v1', autor_id: autor, autor_nome: autor, texto: id, foto_caminho: null, rapida: false, criado_em: em });

describe('conversa por visita', () => {
  it('participa: quem marcou, motorista do carro, loja, vendedor do pedido e admin', () => {
    expect(participaVisita(pessoa('ana', 'vend'), visita, base)).toBe(true);
    expect(participaVisita(pessoa('bia', 'vend'), visita, base)).toBe(true);
    expect(participaVisita(pessoa('rafa', 'mot'), visita, base)).toBe(true);
    expect(participaVisita(pessoa('outro', 'mot'), visita, base)).toBe(false);
    expect(participaVisita(pessoa('joao', 'func'), visita, base)).toBe(true);
    expect(participaVisita(pessoa('lia', 'resp', 'jardins'), visita, base)).toBe(false);
    expect(participaVisita(pessoa('caio', 'vend'), visita, base)).toBe(false);
    expect(participaVisita(pessoa('adm', 'admin', null), visita, base)).toBe(true);
    expect(participaVisita({ ...pessoa('ana', 'vend'), status: 'pendente' }, visita, base)).toBe(false);
  });
  it('não lidas: só de outras pessoas, depois da última leitura', () => {
    let d = { ...dadosVazios(), mensagens: [msg('b', 'rafa', '2026-12-08T10:05:00Z'), msg('a', 'ana', '2026-12-08T10:00:00Z'), msg('c', 'rafa', '2026-12-08T10:10:00Z')] };
    const ana = pessoa('ana', 'vend');
    expect(mensagensDa(d, 'v1').map(m => m.id)).toEqual(['a', 'b', 'c']);
    expect(naoLidas(d, ana)).toBe(2);
    d = aplicar(d, { tipo: 'conversa_lida', visita_id: 'v1', em: '2026-12-08T10:06:00Z' });
    expect(naoLidas(d, ana, 'v1')).toBe(1);
    d = aplicar(d, { tipo: 'conversa_lida', visita_id: 'v1', em: '2026-12-08T09:00:00Z' }); // leitura antiga não volta atrás
    expect(naoLidas(d, ana)).toBe(1);
    d = aplicar(d, { tipo: 'mensagem', mensagem: msg('c', 'rafa', '2026-12-08T10:10:00Z') }); // reenviar não duplica
    expect(d.mensagens.length).toBe(3);
  });
  it('respostas prontas mudam com o papel', () => {
    expect(respostasProntas('mot')).toContain('Cheguei');
    expect(respostasProntas('vend')).toContain('Cliente confirmou');
  });
});
