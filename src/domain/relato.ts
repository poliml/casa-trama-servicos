// Modelo fixo do relato de problema na entrega: os mesmos campos, na mesma
// ordem, para todo mundo. Vira o texto da observação (que vai para o PDF).

export const ONDE_PROBLEMA = ['Centro', 'Borda', 'Franja', 'Canto', 'Avesso', 'Tapete todo'];
export const PASSOS_ENTREGA = ['Voltar para relavar', 'Reparo', 'Desconto ao cliente', 'Vendedor vai ligar', 'Outro'];

export interface Relato { onde: string[]; tamanho: string; cliente: string; passo: string }
export const relatoVazio = (): Relato => ({ onde: [], tamanho: '', cliente: '', passo: '' });

/** O que falta preencher (null = completo). O tamanho é o único campo opcional. */
export function faltaNoRelato(r: Relato): string | null {
  if (!r.onde.length) return 'Marque onde está o problema no tapete.';
  if (!r.cliente.trim()) return 'Escreva o que o cliente disse.';
  if (!r.passo) return 'Escolha o próximo passo combinado.';
  return null;
}

export function textoRelato(r: Relato): string {
  return [
    `Onde: ${r.onde.join(', ')}`,
    `Tamanho aproximado: ${r.tamanho.trim() || 'não informado'}`,
    `O que o cliente disse: ${r.cliente.trim()}`,
    `Próximo passo: ${r.passo}`,
  ].join('\n');
}
