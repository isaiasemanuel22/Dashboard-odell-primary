/** Qué se manda a la tienda al publicar o actualizar un producto (§29.6). */
import type {
  Characteristic,
  Product,
  TiendanubeUploadedImage,
} from '../common/interfaces';
import { normalizeName } from '../common/utils/normalize-name.util';
import {
  hasProductDiscount,
  productSalePrice,
} from '../common/utils/product-discount.util';
import { isPersistableProductImageUrl } from '../products/product-image.util';
import { COLOR_CHARACTERISTIC_ID } from '../products/product-variants.util';
import { localizedText, matchStoreProducts } from './price-comparison.util';
import type { StoreLink } from './price-comparison.util';
import { htmlToText } from './store-product.util';
import type {
  TiendanubeImage,
  TiendanubeProduct,
  TiendanubeVariant,
  TiendanubeVariantInput,
} from './tiendanube.client';

const LANGUAGE = 'es';
/** El mismo recorte que al importar (`toImportedProduct`). */
const DESCRIPTION_MAX = 2000;
const EXCERPT_MAX = 80;

export const NO_PRICE_MESSAGE =
  'Poné un precio mayor a $0 antes de publicarlo en Tiendanube.';
export const VARIANTS_MESSAGE =
  'Tiene talles o variantes: todavía no se puede crear ni actualizar en Tiendanube desde Odell.';
export const NO_VARIANT_MESSAGE =
  'En Tiendanube este producto no tiene dónde cargar precio ni stock. Revisalo en la tienda.';
export const AMBIGUOUS_MESSAGE =
  'Hay más de un producto con ese nombre en Odell o en la tienda. Cambiá el nombre para que no se repita.';
export const STOCK_CHOICE_MESSAGE =
  'En Odell tiene stock 0. Elegí si en Tiendanube queda en 0 o sin límite y probá de nuevo.';

export function missingCategoryWarning(name: string): string {
  return `La categoría «${name}» no está en la tienda: el producto se crea sin ella.`;
}

export interface Listing {
  name: string;
  /** Texto simple; vacío = no se toca el de la tienda. */
  description: string;
  price: number;
  promotionalPrice: number | null;
  /** null = sin límite. */
  stock: number | null;
  images: string[];
}

export type ChangeField =
  'name' | 'description' | 'price' | 'promotionalPrice' | 'stock' | 'images';

export interface PublicationChange {
  field: ChangeField;
  label: string;
  from: string;
  to: string;
}

const LABELS: Record<ChangeField, string> = {
  name: 'Nombre',
  description: 'Descripción',
  price: 'Precio',
  promotionalPrice: 'Precio promocional',
  stock: 'Stock',
  images: 'Fotos',
};

export function toListing(product: Product, available: number): Listing {
  const sale = Math.round(productSalePrice(product));
  return {
    name: product.name.trim(),
    description: (product.description ?? '').replace(/\r\n?/g, '\n').trim(),
    price: Math.max(0, Math.round(Number(product.price) || 0)),
    promotionalPrice: hasProductDiscount(product) && sale > 0 ? sale : null,
    stock: Math.max(0, Math.trunc(Number(available) || 0)),
    images: [
      ...new Set(
        (product.images ?? [])
          .filter((url) => isPersistableProductImageUrl(url))
          .map((url) => url.trim()),
      ),
    ],
  };
}

/** Talles o variantes: en Odell (lo que se elige al vender) o en la tienda. */
export function hasVariants(
  product: Product,
  characteristics: Characteristic[],
  store?: TiendanubeProduct,
): boolean {
  return (
    (store?.variants?.length ?? 0) > 1 ||
    !!product.variantPrices?.length ||
    !!product.characteristics?.some(
      ({ characteristicId }) =>
        characteristicId === COLOR_CHARACTERISTIC_ID ||
        characteristics.some(
          (item) => item.id === characteristicId && item.chosenOnSale,
        ),
    )
  );
}

export function priceText(price: number): string {
  return price.toFixed(2);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Texto simple a HTML: párrafos por línea en blanco y saltos de línea. */
export function descriptionHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/** La tienda ya dice lo mismo: no se pisa, así conserva su formato. */
function sameDescription(storeHtml: string, text: string): boolean {
  const current = htmlToText(storeHtml);
  return (
    current.slice(0, DESCRIPTION_MAX).trim() === text ||
    // Lo que ya mandó Odell, aunque el HTML no guarde los mismos renglones.
    current === htmlToText(descriptionHtml(text))
  );
}

export function parseAmount(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

/** En la tienda, sin promoción puede venir como null, vacío o 0. */
export function storePromotion(variant: TiendanubeVariant): number | null {
  const amount = parseAmount(variant.promotional_price);
  return amount !== null && amount > 0 ? amount : null;
}

export function sameAmount(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) < 0.005;
}

export function sortedImages(store: TiendanubeProduct): TiendanubeImage[] {
  return [...(store.images ?? [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
}

/**
 * El producto de la tienda con la URL de Odell en las fotos que subió Odell:
 * la tienda las copia a su servidor y les cambia la URL.
 */
export function withOdellImages(
  store: TiendanubeProduct,
  uploaded: TiendanubeUploadedImage[] = [],
): TiendanubeProduct {
  if (!uploaded.length) return store;
  const urls = new Map(uploaded.map(({ id, url }) => [id, url]));
  return {
    ...store,
    images: (store.images ?? []).map((image) => ({
      ...image,
      src: urls.get(image.id ?? -1) ?? image.src,
    })),
  };
}

/** Stock de la tienda; null = sin límite, que puede venir vacío. */
export function storeStock(variant: TiendanubeVariant): number | null {
  const stock: unknown = variant.stock;
  return stock === null || stock === undefined || stock === ''
    ? null
    : Number(stock);
}

export function stockText(stock: number | null): string {
  return stock === null ? 'Sin límite' : String(stock);
}

/** El stock como lo entiende la tienda (probado con la real). */
export function stockInput(stock: number | null): TiendanubeVariantInput {
  return stock === null ? { inventory_levels: [{ stock: '' }] } : { stock };
}

function money(amount: number | null, empty: string): string {
  return amount === null ? empty : `$${amount.toLocaleString('es-AR')}`;
}

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return 'Sin descripción';
  return flat.length > EXCERPT_MAX
    ? `${flat.slice(0, EXCERPT_MAX).trimEnd()}…`
    : flat;
}

function photos(count: number): string {
  return count === 1 ? '1 foto' : `${count} fotos`;
}

/** Lo que cambiaría «Actualizar» en un producto de una sola variante. */
export function listingChanges(
  listing: Listing,
  store: TiendanubeProduct,
): PublicationChange[] {
  const changes: PublicationChange[] = [];
  const add = (field: ChangeField, from: string, to: string) =>
    changes.push({ field, label: LABELS[field], from, to });

  const name = localizedText(store.name, LANGUAGE)?.trim() ?? '';
  if (name !== listing.name) add('name', name, listing.name);

  const html = localizedText(store.description, LANGUAGE) ?? '';
  if (listing.description && !sameDescription(html, listing.description)) {
    add('description', excerpt(htmlToText(html)), excerpt(listing.description));
  }

  const variant = store.variants?.[0];
  if (variant) {
    const price = parseAmount(variant.price);
    if (!sameAmount(price, listing.price)) {
      add(
        'price',
        money(price, 'Sin precio'),
        money(listing.price, 'Sin precio'),
      );
    }
    const promotion = storePromotion(variant);
    if (!sameAmount(promotion, listing.promotionalPrice)) {
      add(
        'promotionalPrice',
        money(promotion, 'Sin promoción'),
        money(listing.promotionalPrice, 'Sin promoción'),
      );
    }
    const stock = storeStock(variant);
    if (stock !== listing.stock) {
      add('stock', stockText(stock), stockText(listing.stock));
    }
  }

  const current = sortedImages(store).map((image) => image.src ?? '');
  const samePhotos =
    current.length === listing.images.length &&
    current.every((src, index) => src === listing.images[index]);
  if (listing.images.length && !samePhotos) {
    add('images', photos(current.length), photos(listing.images.length));
  }
  return changes;
}

export type ProductPlacement =
  | { kind: 'found'; store: TiendanubeProduct; linked: boolean }
  | { kind: 'ambiguous' }
  | { kind: 'missing' };

/** Productos de Odell que están en la tienda: uno por producto. */
export function matchedProducts<T extends { id: string; name: string }>(
  odell: T[],
  store: TiendanubeProduct[],
  links: StoreLink[],
): Map<string, { store: TiendanubeProduct; linked: boolean }> {
  const found = new Map<
    string,
    { store: TiendanubeProduct; linked: boolean }
  >();
  for (const match of matchStoreProducts(odell, store, links, LANGUAGE)) {
    if (match.kind !== 'linked' && match.kind !== 'toLink') continue;
    const previous = found.get(match.product.id);
    // Con más de uno en la tienda, manda el publicado.
    if (
      previous &&
      !(previous.store.published === false && match.store.published !== false)
    ) {
      continue;
    }
    found.set(match.product.id, {
      store: match.store,
      linked: match.kind === 'linked',
    });
  }
  return found;
}

/** Dónde está este producto en la tienda, o por qué no se puede saber. */
export function placeProduct<T extends { id: string; name: string }>(
  product: T,
  odell: T[],
  store: TiendanubeProduct[],
  links: StoreLink[],
): ProductPlacement {
  const found = matchedProducts(odell, store, links).get(product.id);
  if (found) return { kind: 'found', ...found };
  const key = normalizeName(product.name);
  const clash =
    // Otro de Odell se llama igual: crear duplicaría el nombre en la tienda.
    odell.some(
      (other) => other.id !== product.id && normalizeName(other.name) === key,
    ) ||
    matchStoreProducts(odell, store, links, LANGUAGE).some(
      (match) =>
        match.key === key ||
        (match.kind === 'ambiguous' &&
          match.candidates.some((other) => other.id === product.id)),
    );
  return { kind: clash ? 'ambiguous' : 'missing' };
}
