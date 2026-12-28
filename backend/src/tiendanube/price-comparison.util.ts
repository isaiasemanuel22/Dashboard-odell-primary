import { Product } from '../common/interfaces';
import { productSalePrice } from '../common/utils/product-discount.util';
import type { TiendanubeProduct, TiendanubeText } from './tiendanube.client';

export type PriceComparisonStatus =
  | 'equal'
  | 'different'
  | 'no_price'
  | 'only_odell'
  | 'only_store'
  | 'ambiguous';

export interface PriceComparisonRow {
  status: PriceComparisonStatus;
  name: string;
  odellProductId: string | null;
  storeProductId: number | null;
  odellPrice: number | null;
  storePriceMin: number | null;
  storePriceMax: number | null;
  storePublished: boolean | null;
  /** Precio de tienda más alejado − precio de Odell. */
  difference: number | null;
}

export interface PriceComparisonSummary {
  matched: number;
  different: number;
  onlyInOdell: number;
  onlyInStore: number;
  ambiguous: number;
}

export interface PriceComparison {
  summary: PriceComparisonSummary;
  rows: PriceComparisonRow[];
}

export type ComparableProduct = Pick<
  Product,
  'id' | 'name' | 'price' | 'discountPercent' | 'discountAmount' | 'published'
>;

const STATUS_ORDER: PriceComparisonStatus[] = [
  'different',
  'ambiguous',
  'no_price',
  'only_odell',
  'only_store',
  'equal',
];

/** Sin tildes, mayúsculas ni espacios repetidos. La ñ se conserva. */
export function normalizeProductName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/(?!(?<=n)\u0303)\p{Diacritic}/giu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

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

/** Precio vigente de cada variante: el promocional si es > 0, si no el de lista. */
function storePrices(product: TiendanubeProduct): number[] {
  return (product.variants ?? []).flatMap((variant) => {
    const promotional = parsePrice(variant.promotional_price);
    if (promotional !== null && promotional > 0) return [promotional];
    const price = parsePrice(variant.price);
    return price === null ? [] : [price];
  });
}

function emptyRow(
  status: PriceComparisonStatus,
  name: string,
): PriceComparisonRow {
  return {
    status,
    name,
    odellProductId: null,
    storeProductId: null,
    odellPrice: null,
    storePriceMin: null,
    storePriceMax: null,
    storePublished: null,
    difference: null,
  };
}

function compareMatch(
  odell: ComparableProduct,
  store: TiendanubeProduct,
): PriceComparisonRow {
  const row: PriceComparisonRow = {
    ...emptyRow('no_price', odell.name),
    odellProductId: odell.id,
    storeProductId: store.id,
    odellPrice: productSalePrice(odell),
    storePublished: store.published ?? null,
  };
  const prices = storePrices(store);
  if (prices.length === 0) return row;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const odellPrice = productSalePrice(odell);
  const farthest =
    Math.abs(max - odellPrice) >= Math.abs(min - odellPrice) ? max : min;
  // Redondeo a centavos para no arrastrar error de coma flotante.
  const difference = Math.round((farthest - odellPrice) * 100) / 100;
  return {
    ...row,
    status: Math.abs(difference) < 0.01 ? 'equal' : 'different',
    storePriceMin: min,
    storePriceMax: max,
    difference,
  };
}

function groupByName<T>(
  items: T[],
  nameOf: (item: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = normalizeProductName(nameOf(item));
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/**
 * Compara precios de Odell contra la tienda (§29.6). Empareja solo por nombre
 * exacto normalizado y no guarda ningún vínculo.
 */
export function comparePrices(
  odellProducts: ComparableProduct[],
  storeProducts: TiendanubeProduct[],
  language = 'es',
): PriceComparison {
  const storeName = (product: TiendanubeProduct): string =>
    localizedText(product.name, language) ?? `Producto ${product.id}`;
  const odellByName = groupByName(odellProducts, (product) => product.name);
  const storeByName = groupByName(storeProducts, storeName);
  const rows: PriceComparisonRow[] = [];

  for (const [key, odell] of odellByName) {
    const store = storeByName.get(key) ?? [];
    // Los internos sin par en la tienda no se informan.
    const published = odell.some((product) => product.published !== false);
    if (store.length === 0 && !published) continue;
    if (odell.length > 1 || store.length > 1) {
      rows.push(emptyRow('ambiguous', odell[0].name));
    } else if (store.length === 1) {
      rows.push(compareMatch(odell[0], store[0]));
    } else {
      rows.push({
        ...emptyRow('only_odell', odell[0].name),
        odellProductId: odell[0].id,
        odellPrice: productSalePrice(odell[0]),
      });
    }
  }

  for (const [key, store] of storeByName) {
    if (odellByName.has(key)) continue;
    if (store.length > 1) {
      rows.push(emptyRow('ambiguous', storeName(store[0])));
      continue;
    }
    const prices = storePrices(store[0]);
    rows.push({
      ...emptyRow('only_store', storeName(store[0])),
      storeProductId: store[0].id,
      storePriceMin: prices.length ? Math.min(...prices) : null,
      storePriceMax: prices.length ? Math.max(...prices) : null,
      storePublished: store[0].published ?? null,
    });
  }

  rows.sort(
    (a, b) =>
      STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
      (a.status === 'different'
        ? Math.abs(b.difference ?? 0) - Math.abs(a.difference ?? 0)
        : 0) ||
      a.name.localeCompare(b.name, 'es'),
  );

  const count = (status: PriceComparisonStatus): number =>
    rows.filter((row) => row.status === status).length;
  return {
    summary: {
      matched: count('equal') + count('different') + count('no_price'),
      different: count('different'),
      onlyInOdell: count('only_odell'),
      onlyInStore: count('only_store'),
      ambiguous: count('ambiguous'),
    },
    rows,
  };
}
