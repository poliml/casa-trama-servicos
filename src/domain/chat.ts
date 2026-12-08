// Conversa por visita da agenda. Quem participa segue a mesma regra do banco
// (privado.participa_visita, migração 0006).
import type { Dados, Mensagem, Papel, Perfil, Visita } from './tipos';

export function participaVisita(eu: Perfil, v: Visita, d: Pick<Dados, 'carros' | 'pedidos'>): boolean {
  if (eu.status !== 'ativo') return false;
  if (eu.papel === 'admin' || v.criado_por === eu.id) return true;
  if (eu.papel === 'mot') {
    const carro = (d.carros ?? []).find(c => c.id === v.carro_id);
    return !carro?.motorista_id || carro.motorista_id === eu.id;
  }
  if ((eu.papel === 'func' || eu.papel === 'resp') && v.loja_id === eu.loja_id) return true;
  return !!v.pedido_id && d.pedidos.some(p => p.id === v.pedido_id && p.vendedor_id === eu.id);
}

export const mensagensDa = (d: Pick<Dados, 'mensagens'>, visitaId: string): Mensagem[] =>
  (d.mensagens ?? []).filter(m => m.visita_id === visitaId).sort((a, b) => a.criado_em.localeCompare(b.criado_em) || a.id.localeCompare(b.id));

/** Mensagens de outras pessoas que chegaram depois da última vez que li a conversa. */
export function naoLidas(d: Pick<Dados, 'mensagens' | 'conversas'>, eu: Perfil, visitaId?: string): number {
  return (d.mensagens ?? []).filter(m =>
    m.autor_id !== eu.id && (!visitaId || m.visita_id === visitaId) && m.criado_em > ((d.conversas ?? {})[m.visita_id] ?? '')).length;
}

/** Respostas prontas: um toque e a mensagem vai. */
export function respostasProntas(papel: Papel): string[] {
  if (papel === 'mot') return ['Cheguei', 'A caminho', 'Cliente não atende', 'Endereço não confere', 'Vou atrasar uns 15 min', 'Coletado', 'Entregue'];
  if (papel === 'func') return ['Cheguei', 'Cliente não atende', 'Coletado', 'Entregue'];
  return ['Cliente confirmou', 'Cliente pediu para ligar antes', 'Cliente vai atrasar', 'Pode reagendar?', 'Obrigado!'];
}
