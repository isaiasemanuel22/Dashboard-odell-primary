import { Product } from '../common/interfaces';
import { normalizeName } from '../common/utils/normalize-name.util';
import { productSalePrice } from '../common/utils/product-discount.util';
import {
  salePriceForSelection,
  type VariantContext,
} from '../products/product-variants.util';
import { localizedText, variantPrice } from './store-values.util';
import { storeVariantSelections } from './store-variants.util';
import type { TiendanubeProduct } from './tiendanube.client';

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
  | 'id'
  | 'name'
  | 'price'
  | 'discountPercent'
  | 'discountAmount'
  | 'published'
  | 'characteristics'
  | 'variantPrices'
  | 'supplyPricing'
>;

const STATUS_ORDER: PriceComparisonStatus[] = [
  'different',
  'ambiguous',
  'no_price',
  'only_odell',
  'only_store',
  'equal',
];

export const normalizeProductName = normalizeName;

export { localizedText, variantPrice };

function storePrices(product: TiendanubeProduct): number[] {
  return (product.variants ?? []).flatMap((variant) => {
    const price = variantPrice(variant);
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

/**
 * Con talles o colores (§31), cada variante contra su precio en Odell: queda la
 * de mayor diferencia. null si no se pueden emparejar.
 */
function farthestVariant(
  odell: ComparableProduct,
  store: TiendanubeProduct,
  context?: VariantContext,
): { odellPrice: number; storePrice: number } | null {
  if (!context || !odell.characteristics?.length) return null;
  const selections = storeVariantSelections(store, context);
  if (!selections) return null;
  const pairs = (store.variants ?? []).flatMap((variant, index) => {
    const storePrice = variantPrice(variant);
    return storePrice === null
      ? []
      : [
          {
            odellPrice: salePriceForSelection(odell, selections[index]),
            storePrice,
          },
        ];
  });
  const gap = (pair: (typeof pairs)[number]) =>
    Math.abs(pair.storePrice - pair.odellPrice);
  return pairs.length
    ? pairs.reduce((best, pair) => (gap(pair) > gap(best) ? pair : best))
    : null;
}

function compareMatch(
  odell: ComparableProduct,
  store: TiendanubeProduct,
  context?: VariantContext,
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
  const variant = farthestVariant(odell, store, context);
  const odellPrice = variant?.odellPrice ?? productSalePrice(odell);
  const farthest =
    variant?.storePrice ??
    (Math.abs(max - odellPrice) >= Math.abs(min - odellPrice) ? max : min);
  // Redondeo a centavos para no arrastrar error de coma flotante.
  const difference = Math.round((farthest - odellPrice) * 100) / 100;
  return {
    ...row,
    status: Math.abs(difference) < 0.01 ? 'equal' : 'different',
    odellPrice,
    // Si difiere una variante, se muestra esa.
    storePriceMin: variant && difference ? farthest : min,
    storePriceMax: variant && difference ? farthest : max,
    difference,
  };
}

/** El mismo producto con distinto nombre (§29.6): tienda → Odell. */
const NAME_ALIASES = new Map<string, string>([
  ['articulado dragon', 'dragon articulado'],
  ['balance tetris', 'tetriz balancin eco'],
  ['fidget infinito', 'cubo infinito'],
]);

export function storeProductName(
  product: TiendanubeProduct,
  language = 'es',
): string {
  return (
    localizedText(product.name, language)?.trim() || `Producto ${product.id}`
  );
}

export interface StoreLink {
  id: string;
  productId: string | null;
}

export type StoreMatch<T> = {
  store: TiendanubeProduct;
  name: string;
  /** Nombre normalizado con el que se lo busca en Odell. */
  key: string;
} & (
  | { kind: 'linked' | 'toLink'; product: T }
  | { kind: 'ambiguous'; candidates: T[] }
  | { kind: 'deleted' | 'new' }
);

/**
 * Empareja cada producto de la tienda (§29.6): primero por vínculo guardado,
 * después por nombre normalizado y los pares confirmados.
 */
export function matchStoreProducts<T extends { id: string; name: string }>(
  odellProducts: T[],
  storeProducts: TiendanubeProduct[],
  links: StoreLink[] = [],
  language = 'es',
): StoreMatch<T>[] {
  const byId = new Map(odellProducts.map((product) => [product.id, product]));
  const byName = new Map<string, T[]>();
  for (const product of odellProducts) {
    const key = normalizeProductName(product.name);
    byName.set(key, [...(byName.get(key) ?? []), product]);
  }
  const linkByStoreId = new Map(links.map((link) => [link.id, link]));
  const linkedProduct = (store: TiendanubeProduct): T | undefined =>
    byId.get(linkByStoreId.get(String(store.id))?.productId ?? '');

  const entries = storeProducts.map((store) => {
    const name = storeProductName(store, language);
    const own = normalizeProductName(name);
    const key = byName.has(own) ? own : (NAME_ALIASES.get(own) ?? own);
    return { store, name, key };
  });
  const keyCount = new Map<string, number>();
  for (const { key } of entries) {
    keyCount.set(key, (keyCount.get(key) ?? 0) + 1);
  }
  const claimed = new Set(
    storeProducts.flatMap((store) => linkedProduct(store)?.id ?? []),
  );

  return entries.map((entry): StoreMatch<T> => {
    const linked = linkedProduct(entry.store);
    if (linked) return { ...entry, kind: 'linked', product: linked };
    const candidates = byName.get(entry.key) ?? [];
    const repeated = (keyCount.get(entry.key) ?? 0) > 1;
    if (
      candidates.length === 1 &&
      !repeated &&
      !claimed.has(candidates[0].id)
    ) {
      return { ...entry, kind: 'toLink', product: candidates[0] };
    }
    if (candidates.length) {
      return { ...entry, kind: 'ambiguous', candidates };
    }
    if (linkByStoreId.has(String(entry.store.id))) {
      return { ...entry, kind: 'deleted' };
    }
    return repeated
      ? { ...entry, kind: 'ambiguous', candidates }
      : { ...entry, kind: 'new' };
  });
}

/** Compara precios de Odell contra la tienda (§29.6). No guarda vínculos. */
export function comparePrices(
  odellProducts: ComparableProduct[],
  storeProducts: TiendanubeProduct[],
  language = 'es',
  links: StoreLink[] = [],
  context?: VariantContext,
): PriceComparison {
  const rows: PriceComparisonRow[] = [];
  const used = new Set<string>();
  const ambiguousKeys = new Set<string>();

  for (const match of matchStoreProducts(
    odellProducts,
    storeProducts,
    links,
    language,
  )) {
    if (match.kind === 'linked' || match.kind === 'toLink') {
      used.add(match.product.id);
      rows.push(compareMatch(match.product, match.store, context));
    } else if (match.kind === 'ambiguous') {
      for (const product of match.candidates) used.add(product.id);
      if (ambiguousKeys.has(match.key)) continue;
      ambiguousKeys.add(match.key);
      rows.push(emptyRow('ambiguous', match.candidates[0]?.name ?? match.name));
    } else {
      const prices = storePrices(match.store);
      rows.push({
        ...emptyRow('only_store', match.name),
        storeProductId: match.store.id,
        storePriceMin: prices.length ? Math.min(...prices) : null,
        storePriceMax: prices.length ? Math.max(...prices) : null,
        storePublished: match.store.published ?? null,
      });
    }
  }

  const odellOnly = new Map<string, ComparableProduct[]>();
  for (const product of odellProducts) {
    if (used.has(product.id)) continue;
    const key = normalizeProductName(product.name);
    odellOnly.set(key, [...(odellOnly.get(key) ?? []), product]);
  }
  for (const group of odellOnly.values()) {
    // Los internos sin par en la tienda no se informan.
    if (!group.some((product) => product.published !== false)) continue;
    rows.push(
      group.length > 1
        ? emptyRow('ambiguous', group[0].name)
        : {
            ...emptyRow('only_odell', group[0].name),
            odellProductId: group[0].id,
            odellPrice: productSalePrice(group[0]),
          },
    );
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
