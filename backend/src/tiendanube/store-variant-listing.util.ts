/**
 * Talles y colores de Odell → variantes de la tienda (§29.6 y §31): qué precio
 * y stock va en cada una, qué falta agregar y qué sobra.
 */
import type {
  Characteristic,
  ColorConfig,
  OptionRef,
  Product,
} from '../common/interfaces';
import { normalizeName } from '../common/utils/normalize-name.util';
import { hasProductDiscount } from '../common/utils/product-discount.util';
import {
  COLOR_CHARACTERISTIC_ID,
  isChosenOnSale,
  priceForSelection,
  salePriceForSelection,
  stockDimensions,
  type VariantContext,
} from '../products/product-variants.util';
import { isColorName, readVariants } from './store-variants.util';
import type { TiendanubeProduct, TiendanubeVariant } from './tiendanube.client';

/** Máximos de Tiendanube. */
const MAX_ATTRIBUTES = 3;
const MAX_VARIANTS = 1000;

export const TOO_MANY_ATTRIBUTES_MESSAGE =
  'Tiendanube admite hasta 3 características para elegir y este producto tiene más.';
export const TOO_MANY_VARIANTS_MESSAGE =
  'Tiendanube admite hasta 1.000 combinaciones por producto y este tiene más.';
export const STORE_ONLY_VARIANTS_MESSAGE =
  'En Tiendanube tiene talles o variantes que en Odell no están. Cargá las características en el producto y probá de nuevo.';
export const STORE_WITHOUT_VARIANTS_MESSAGE =
  'En Tiendanube está cargado sin talles ni colores. Agregalos en la tienda y probá de nuevo.';
export const UNREADABLE_VARIANTS_MESSAGE =
  'No se entiende qué es cada variante en la tienda. Revisá que todas tengan su talle o color y que no haya repetidas.';

export interface VariantAmounts {
  price: number;
  promotionalPrice: number | null;
  /** null = sin límite. */
  stock: number | null;
}

export interface ListedVariant extends VariantAmounts {
  /** «XL · Negro». */
  label: string;
  /** Un valor por atributo, en el orden de la tienda. */
  values: string[];
  /** La de la tienda; null = hay que agregarla. */
  store: TiendanubeVariant | null;
}

export interface VariantListing {
  attributes: string[];
  variants: ListedVariant[];
  /** Están en la tienda y en Odell ya no se venden: no se borran. */
  leftovers: { label: string; store: TiendanubeVariant }[];
  /** Características que no separan stock: todas sus opciones dan el total. */
  sharedStock: string[];
}

export type VariantListingResult =
  | { kind: 'blocked'; message: string }
  /** Una sola variante; `selection` si tiene opciones únicas. */
  | { kind: 'single'; selection: OptionRef[] }
  | { kind: 'variants'; listing: VariantListing };

interface Dimension {
  id: string;
  name: string;
  options: { id: string; label: string }[];
}

/** Precio de lista y promocional de lo elegido, como van a la tienda. */
export function selectionPrices(
  product: Product,
  selection: OptionRef[],
): Pick<VariantAmounts, 'price' | 'promotionalPrice'> {
  const price = Math.round(Number(priceForSelection(product, selection)) || 0);
  const sale = Math.round(salePriceForSelection(product, selection));
  return {
    price: Math.max(0, price),
    promotionalPrice: hasProductDiscount(product) && sale > 0 ? sale : null,
  };
}

/** `product` con su `supplyPricing`: cada talle usa su propio precio. */
export function listVariants(
  product: Product,
  context: VariantContext,
  availableFor: (selection: OptionRef[]) => number,
  store?: TiendanubeProduct,
): VariantListingResult {
  const blocked = (message: string): VariantListingResult => ({
    kind: 'blocked',
    message,
  });
  const dimensions = saleDimensions(product, context);
  const several = dimensions.filter((item) => item.options.length > 1);

  if (!store?.attributes?.length) {
    if ((store?.variants?.length ?? 0) > 1) {
      return blocked(UNREADABLE_VARIANTS_MESSAGE);
    }
    if (!several.length) {
      return { kind: 'single', selection: dimensions.map(onlyOption) };
    }
    if (store) return blocked(STORE_WITHOUT_VARIANTS_MESSAGE);
    if (several.length > MAX_ATTRIBUTES) {
      return blocked(TOO_MANY_ATTRIBUTES_MESSAGE);
    }
  } else if (!dimensions.length) {
    return (store.variants?.length ?? 0) > 1
      ? blocked(STORE_ONLY_VARIANTS_MESSAGE)
      : { kind: 'single', selection: [] };
  }

  const read = store ? readVariants(store) : null;
  if (store && !read) return blocked(UNREADABLE_VARIANTS_MESSAGE);

  const attributes: { name: string; dimension: Dimension }[] = [];
  for (const name of read?.names ?? several.map((item) => item.name)) {
    const dimension = dimensions.find((item) => sameAttribute(item, name));
    if (!dimension) {
      return blocked(
        `En Tiendanube se elige «${name}» y en Odell este producto no lo tiene. Cargalo en el producto y probá de nuevo.`,
      );
    }
    attributes.push({ name, dimension });
  }
  const missing = several.find(
    (item) => !attributes.some(({ dimension }) => dimension === item),
  );
  if (missing) {
    return blocked(
      `En Tiendanube no se elige «${missing.name}» y en Odell sí. Agregalo en la tienda y probá de nuevo.`,
    );
  }
  const count = attributes.reduce(
    (total, { dimension }) => total * dimension.options.length,
    1,
  );
  if (count > MAX_VARIANTS) return blocked(TOO_MANY_VARIANTS_MESSAGE);

  const stored = new Map<string, TiendanubeVariant>();
  for (const [index, variant] of (store?.variants ?? []).entries()) {
    const key = valuesKey(read!.values[index]);
    if (stored.has(key)) return blocked(UNREADABLE_VARIANTS_MESSAGE);
    stored.set(key, variant);
  }
  const spelling = (index: number, label: string) =>
    read?.values
      .map((row) => row[index])
      .find((value) => normalizeName(value) === normalizeName(label)) ?? label;

  let combos: { id: string; label: string }[][] = [[]];
  for (const { dimension } of attributes) {
    combos = combos.flatMap((combo) =>
      dimension.options.map((option) => [...combo, option]),
    );
  }
  const fixed = dimensions
    .filter((item) => !attributes.some(({ dimension }) => dimension === item))
    .map(onlyOption);
  const variants = combos.map((combo): ListedVariant => {
    const selection = [
      ...combo.map((option, index) => ({
        characteristicId: attributes[index].dimension.id,
        optionId: option.id,
      })),
      ...fixed,
    ];
    const key = valuesKey(combo.map((option) => option.label));
    const match = stored.get(key) ?? null;
    stored.delete(key);
    return {
      label: combo.map((option) => option.label).join(' · '),
      values: combo.map((option, index) => spelling(index, option.label)),
      ...selectionPrices(product, selection),
      stock: Math.max(0, Math.trunc(Number(availableFor(selection)) || 0)),
      store: match,
    };
  });

  const separated = stockDimensions(product, context);
  return {
    kind: 'variants',
    listing: {
      attributes: attributes.map(({ name }) => name),
      variants,
      leftovers: [...stored.values()].map((variant) => ({
        label: read!.values[store!.variants!.indexOf(variant)].join(' · '),
        store: variant,
      })),
      sharedStock: several
        .filter(
          (item) =>
            !separated.some(
              ({ characteristicId }) => characteristicId === item.id,
            ),
        )
        .map((item) => item.name),
    },
  };
}

/** Lo que se elige al vender, con Color al final. */
function saleDimensions(
  product: Product,
  context: VariantContext,
): Dimension[] {
  return (product.characteristics ?? [])
    .filter(({ characteristicId }) => isChosenOnSale(characteristicId, context))
    .map(({ characteristicId: id, optionIds }) => {
      const { name, options } = source(id, context);
      return {
        id,
        name,
        options: options.filter((option) => optionIds.includes(option.id)),
      };
    })
    .filter((item) => item.options.length > 0)
    .sort(
      (a, b) =>
        Number(a.id === COLOR_CHARACTERISTIC_ID) -
        Number(b.id === COLOR_CHARACTERISTIC_ID),
    );
}

function source(
  id: string,
  { characteristics, colors }: VariantContext,
): { name: string; options: { id: string; label: string }[] } {
  if (id === COLOR_CHARACTERISTIC_ID) {
    return {
      name: 'Color',
      options: colors.map((color: ColorConfig) => ({
        id: color.id,
        label: color.name.trim(),
      })),
    };
  }
  const found = characteristics.find((item: Characteristic) => item.id === id);
  return {
    name: found?.name.trim() ?? id,
    options: (found?.options ?? []).map((option) => ({
      id: option.id,
      label: option.label.trim(),
    })),
  };
}

function sameAttribute(dimension: Dimension, name: string): boolean {
  return dimension.id === COLOR_CHARACTERISTIC_ID
    ? isColorName(name)
    : normalizeName(dimension.name) === normalizeName(name);
}

function onlyOption(dimension: Dimension): OptionRef {
  return { characteristicId: dimension.id, optionId: dimension.options[0].id };
}

function valuesKey(values: string[]): string {
  return values.map(normalizeName).join('\n');
}
