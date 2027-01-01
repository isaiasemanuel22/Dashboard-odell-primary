import { ProductType } from '../common/enums';
import { isPersistableProductImageUrl } from '../products/product-image.util';
import type { ImportedProductData } from '../products/products.service';
import {
  localizedText,
  normalizeProductName,
  storeProductName,
  variantPrice,
} from './price-comparison.util';
import type { ImportedVariants } from './store-variants.util';
import type { TiendanubeProduct } from './tiendanube.client';

const NAME_MAX = 255;
const DESCRIPTION_MAX = 2000;
const STAMPED = /(^|[^\p{L}])(remeras?|cuadros?)($|[^\p{L}])/u;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
  uuml: 'ü',
  Uuml: 'Ü',
  iexcl: '¡',
  iquest: '¿',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  deg: '°',
  ordm: 'º',
  ordf: 'ª',
  times: '×',
};

function decodeEntity(match: string, name: string): string {
  if (name.startsWith('#')) {
    const hex = name[1] === 'x' || name[1] === 'X';
    const code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  }
  return ENTITIES[name] ?? match;
}

/** HTML de la tienda a texto plano, con las entidades decodificadas. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\b[^>]*>|<\/(p|div|h[1-6]|ul|ol|tr)>/gi, '\n')
    .replace(/<\/?[a-z!][^>]*>/gi, '')
    .replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z]+);/g, decodeEntity)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Área en Odell de un producto de la tienda: remeras y cuadros, Estampado. */
export function storeProductType(
  product: TiendanubeProduct,
  language = 'es',
): ImportedProductData['type'] {
  const name = storeProductName(product, language);
  const storeCategories = (product.categories ?? []).flatMap((category) => {
    const text = localizedText(category.name, language);
    return text ? [normalizeProductName(text)] : [];
  });
  return [normalizeProductName(name), ...storeCategories].some((text) =>
    STAMPED.test(text),
  )
    ? ProductType.ESTAMPADO
    : ProductType.FDM;
}

/** Datos con los que se crea en Odell un producto de la tienda (§29.6). */
export function toImportedProduct(
  product: TiendanubeProduct,
  categoryIds: string[] = [],
  variants?: ImportedVariants,
  language = 'es',
): ImportedProductData {
  const name = storeProductName(product, language);
  const variant = product.variants?.[0];
  const price =
    variants?.price ?? Math.max(0, (variant && variantPrice(variant)) || 0);
  const stock = Number(variant?.stock ?? 0);
  const description = htmlToText(
    localizedText(product.description, language) ?? '',
  )
    .slice(0, DESCRIPTION_MAX)
    .trim();

  return {
    name: name.slice(0, NAME_MAX).trim(),
    description: description || undefined,
    images: [...(product.images ?? [])]
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .flatMap((image) =>
        isPersistableProductImageUrl(image.src) ? [image.src!.trim()] : [],
      ),
    price,
    stock: Number.isFinite(stock) ? Math.max(0, Math.trunc(stock)) : 0,
    published: product.published !== false && price > 0,
    type: storeProductType(product, language),
    categoryIds,
    characteristics: variants?.characteristics,
    variantPrices: variants?.variantPrices,
    variantStock: variants?.variantStock,
  };
}
