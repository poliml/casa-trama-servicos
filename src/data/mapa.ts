// Endereço → ponto no mapa, pelo serviço gratuito do OpenStreetMap (Nominatim).
// Regras de uso do serviço: no máximo 1 consulta por segundo e nada de busca
// enquanto a pessoa digita. Por isso só consultamos quando ela toca em
// "Conferir endereço", e guardamos o ponto na visita (não se consulta de novo).
// https://operations.osmfoundation.org/policies/nominatim/
export interface Lugar { lat: number; lng: number; nome: string }

/**
 * Consulta ao mapa desligada por decisão do Lucas (2026-12-08): por enquanto o app
 * não usa nenhuma API externa. Com false, geocodificar devolve null sem sair do
 * aparelho e a tela esconde o botão "Conferir no mapa".
 */
export const MAPA_LIGADO = false;

let ultima = 0;

export async function geocodificar(endereco: string): Promise<Lugar | null> {
  const q = endereco.trim();
  if (!MAPA_LIGADO || q.length < 5) return null;
  const espera = ultima + 1100 - Date.now();
  if (espera > 0) await new Promise(r => setTimeout(r, espera));
  ultima = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: 'jsonv2', limit: '1', countrycodes: 'br', 'accept-language': 'pt-BR' })}`;
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('O mapa não respondeu. Tente de novo em instantes.');
  const lista = (await r.json()) as { lat: string; lon: string; display_name: string }[];
  const p = lista[0];
  return p ? { lat: Number(p.lat), lng: Number(p.lon), nome: p.display_name } : null;
}
