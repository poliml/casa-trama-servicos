// Operações de escrita. Cada uma é aplicada na hora no aparelho (para funcionar
// offline) e guardada numa fila até ser enviada ao Supabase.
import { etapaAtual } from '../domain/regras';
import type { Carro, ConfigLogistica, Dados, Empresa, Mensagem, Regiao, SituacaoVisita, Visita, Evento, Followup, Foto, Ocorrencia, Item, Oferta, Pedido, Servico, StatusCadastro } from '../domain/tipos';

export type Op =
  | { tipo: 'pedido'; pedido: Pedido; itens: Item[]; eventos: Evento[] }
  | { tipo: 'evento'; evento: Evento }
  | { tipo: 'foto'; foto: Foto }                 // a imagem fica guardada no aparelho até subir
  | { tipo: 'followup'; followup: Followup }
  | { tipo: 'ocorrencia'; ocorrencia: Ocorrencia }
  | { tipo: 'lido'; chaves: string[] }
  | { tipo: 'empresa'; empresa: Empresa; ofertas: Oferta[] }
  | { tipo: 'empresa_excluir'; id: string }
  | { tipo: 'servico'; servico: Servico }
  | { tipo: 'cadastro'; perfilId: string; aprovar: boolean }
  // agenda: a reserva em si vai direto ao banco (precisa de internet para conferir a vaga);
  // 'visita' só coloca no aparelho a visita que o banco já aceitou
  | { tipo: 'visita'; visita: Visita }
  | { tipo: 'visita_situacao'; id: string; situacao: SituacaoVisita; nota: string; por_nome: string }
  | { tipo: 'carro'; carro: Carro }
  | { tipo: 'regiao'; regiao: Regiao }
  | { tipo: 'logistica'; config: ConfigLogistica }
  // conversa da visita: a foto, se houver, fica no aparelho até subir (como em 'foto')
  | { tipo: 'mensagem'; mensagem: Mensagem }
  | { tipo: 'conversa_lida'; visita_id: string; em: string };

export interface OpNaFila { id: string; criadaEm: number; op: Op; tentativas: number }

export const descreverOp = (op: Op): string => {
  switch (op.tipo) {
    case 'pedido': return `Pedido ${op.pedido.numero}`;
    case 'evento': return `Mudança de etapa (${op.evento.etapa})`;
    case 'foto': return 'Foto de item';
    case 'ocorrencia': return `Problema na ${op.ocorrencia.momento === 'entrega' ? 'entrega' : 'volta'} (${op.ocorrencia.problemas.join(', ')})`;
    case 'followup': return `Follow-up (${op.followup.motivo})`;
    case 'lido': return 'Avisos lidos';
    case 'empresa': return `Empresa ${op.empresa.nome}`;
    case 'empresa_excluir': return 'Exclusão de empresa';
    case 'servico': return `Serviço ${op.servico.nome}`;
    case 'cadastro': return op.aprovar ? 'Aprovação de cadastro' : 'Recusa de cadastro';
    case 'visita': return `Visita de ${op.visita.cliente_nome}`;
    case 'visita_situacao': return `Visita (${op.situacao})`;
    case 'carro': return `Carro ${op.carro.nome}`;
    case 'regiao': return `Região ${op.regiao.nome}`;
    case 'logistica': return 'Base e tempos da agenda';
    case 'mensagem': return `Mensagem na conversa (${op.mensagem.texto.slice(0, 30) || 'foto'})`;
    case 'conversa_lida': return 'Conversa lida';
  }
};

const semDuplicar = <T extends { id: string }>(lista: T[], novos: T[]) => [...lista.filter(x => !novos.some(n => n.id === x.id)), ...novos];

/** Aplica a operação nos dados locais (sem tocar no original). */
export function aplicar(d: Dados, op: Op): Dados {
  switch (op.tipo) {
    case 'pedido':
      return { ...d, pedidos: semDuplicar(d.pedidos, [op.pedido]), itens: semDuplicar(d.itens, op.itens), eventos: semDuplicar(d.eventos, op.eventos) };
    case 'evento': {
      const eventos = semDuplicar(d.eventos, [op.evento]);
      const doItem = eventos.filter(e => e.item_id === op.evento.item_id);
      return {
        ...d, eventos,
        itens: d.itens.map(i => {
          if (i.id !== op.evento.item_id) return i;
          const etapa = etapaAtual(doItem, i.etapa);
          const ultimo = doItem.filter(e => e.etapa === etapa).sort((a, b) => a.em.localeCompare(b.em)).at(-1);
          return { ...i, etapa, etapa_em: ultimo?.em ?? i.etapa_em };
        }),
      };
    }
    case 'foto': return { ...d, fotos: semDuplicar(d.fotos, [op.foto]) };
    case 'followup': return { ...d, followups: semDuplicar(d.followups, [op.followup]) };
    case 'ocorrencia': return { ...d, ocorrencias: semDuplicar(d.ocorrencias ?? [], [op.ocorrencia]) };
    case 'lido': return { ...d, lidos: [...new Set([...d.lidos, ...op.chaves])] };
    case 'empresa':
      return { ...d, empresas: semDuplicar(d.empresas, [op.empresa]), ofertas: [...d.ofertas.filter(o => o.empresa_id !== op.empresa.id), ...op.ofertas] };
    case 'empresa_excluir':
      return { ...d, empresas: d.empresas.filter(e => e.id !== op.id), ofertas: d.ofertas.filter(o => o.empresa_id !== op.id) };
    case 'servico': return { ...d, servicos: semDuplicar(d.servicos, [op.servico]) };
    case 'cadastro': {
      const status: StatusCadastro = op.aprovar ? 'ativo' : 'recusado';
      return { ...d, perfis: d.perfis.map(p => (p.id === op.perfilId ? { ...p, status } : p)) };
    }
    case 'visita': return { ...d, visitas: semDuplicar(d.visitas ?? [], [op.visita]) };
    case 'visita_situacao':
      return {
        ...d, visitas: (d.visitas ?? []).map(v => (v.id !== op.id ? v : {
          ...v, situacao: op.situacao, obs: op.nota.trim() ? [v.obs, `${op.por_nome}: ${op.nota.trim()}`].filter(Boolean).join('\n') : v.obs,
        })),
      };
    case 'carro': return { ...d, carros: semDuplicar(d.carros ?? [], [op.carro]) };
    case 'regiao': return { ...d, regioes: semDuplicar(d.regioes ?? [], [op.regiao]) };
    case 'logistica': return { ...d, logistica: op.config };
    case 'mensagem': return { ...d, mensagens: semDuplicar(d.mensagens ?? [], [op.mensagem]) };
    case 'conversa_lida': {
      const atual = (d.conversas ?? {})[op.visita_id] ?? '';
      return op.em > atual ? { ...d, conversas: { ...(d.conversas ?? {}), [op.visita_id]: op.em } } : d;
    }
  }
}
