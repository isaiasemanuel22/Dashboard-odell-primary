import type { TiendanubeText, TiendanubeVariant } from './tiendanube.client';

export function localizedText(
  text: TiendanubeText | undefined,
  language = 'es',
): string | null {
  if (!text) return null;
  return text[language] || text.es || Object.values(text).find(Boolean) || null;
}

function parsePrice(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const price = Number(value);
  return Number.isFinite(price) ? price : null;
}

/** Precio vigente de la variante: el promocional si es > 0, si no el de lista. */
export function variantPrice(variant: TiendanubeVariant): number | null {
  const promotional = parsePrice(variant.promotional_price);
  if (promotional !== null && promotional > 0) return promotional;
  return parsePrice(variant.price);
}
