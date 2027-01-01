/**
 * Talles y colores de la tienda ↔ características de Odell (§29.6 y §31).
 */
import { randomUUID } from 'crypto';
import type {
  Characteristic,
  ColorConfig,
  OptionRef,
  ProductCharacteristic,
  VariantPrice,
  VariantStockCell,
} from '../common/interfaces';
import { normalizeName } from '../common/utils/normalize-name.util';
import {
  COLOR_CHARACTERISTIC_ID,
  type VariantContext,
} from '../products/product-variants.util';
import { DEFAULT_COLOR_CATALOG } from '../store/default-colors.seed';
import { localizedText, variantPrice } from './store-values.util';
import type { TiendanubeProduct } from './tiendanube.client';

const NAME_MAX = 60;
const COLOR_NAMES = ['color', 'colores'];

const MESSAGES = {
  unreadable:
    'No se entiende qué es cada variante. Revisá en la tienda que todas tengan su talle o color.',
  incomplete:
    'En la tienda le faltan combinaciones (por ejemplo, un talle sin uno de los colores). Completalas y probá de nuevo.',
  price:
    'Alguna variante no tiene precio en la tienda. Cargalo y probá de nuevo.',
  brand:
    'Tiene la marca como variante: en el dashboard la marca no se elige al vender.',
};

export interface ImportedVariants {
  /** El que más se repite; el resto va en `variantPrices`. */
  price: number;
  characteristics: ProductCharacteristic[];
  variantPrices?: VariantPrice[];
  /** «Sin límite» en la tienda entra en 0, como en los demás productos. */
  variantStock: VariantStockCell[];
}

export type VariantsResult =
  | { ok: true; variants: ImportedVariants; detail: string }
  | { ok: false; message: string };

interface Dimension {
  name: string;
  isColor: boolean;
  /** Valor normalizado → como está escrito en la tienda, en orden. */
  values: Map<string, string>;
}

interface Row {
  /** Valor normalizado por dimensión. */
  keys: string[];
  price: number;
  stock: number;
}

export const isColorName = (name: string): boolean =>
  COLOR_NAMES.includes(normalizeName(name));

export const hasStoreVariants = (product: TiendanubeProduct): boolean =>
  (product.variants?.length ?? 0) > 1;

/** Valor normalizado → primera escritura, en el orden de la tienda. */
function firstSpelling(labels: string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (const label of labels) {
    const key = normalizeName(label);
    if (!values.has(key)) values.set(key, label);
  }
  return values;
}

/** Nombre y valores de cada variante; null si alguna no se entiende. */
export function readVariants(
  product: TiendanubeProduct,
  language = 'es',
): { names: string[]; values: string[][] } | null {
  const names = (product.attributes ?? []).map(
    (name) => localizedText(name, language)?.trim() ?? '',
  );
  const values = (product.variants ?? []).map((variant) =>
    (variant.values ?? []).map(
      (value) => localizedText(value, language)?.trim() ?? '',
    ),
  );
  const valid = (text: string) => !!text && text.length <= NAME_MAX;
  const readable =
    names.length > 0 &&
    names.every(valid) &&
    new Set(names.map(normalizeName)).size === names.length &&
    values.every((row) => row.length === names.length && row.every(valid));
  return readable ? { names, values } : null;
}

/**
 * Traduce las variantes de la tienda. Suma a `context` las características,
 * opciones y colores que falten: para la vista previa, pasarle una copia.
 * Si algo no se puede traducir no cambia nada.
 */
export class StoreVariantReader {
  private readonly added: string[] = [];

  constructor(
    private readonly context: VariantContext,
    private readonly nextId: (
      prefix: string,
      items: { id: string }[],
    ) => string,
    private readonly now: string,
    private readonly language = 'es',
  ) {}

  /** «Talle: XXL», «Color: Negro»… lo que se sumó a Ajustes. */
  addedNames(): string[] {
    return [...this.added];
  }

  read(product: TiendanubeProduct): VariantsResult {
    const fail = (message: string): VariantsResult => ({ ok: false, message });
    const read = readVariants(product, this.language);
    if (!read) return fail(MESSAGES.unreadable);

    const dimensions = read.names.map((name, index): Dimension => ({
      name,
      isColor: isColorName(name),
      values: firstSpelling(read.values.map((row) => row[index])),
    }));
    if (dimensions.some((item) => normalizeName(item.name) === 'marca')) {
      return fail(MESSAGES.brand);
    }

    const rows: Row[] = [];
    for (const [index, variant] of (product.variants ?? []).entries()) {
      const price = variantPrice(variant);
      if (!price || price <= 0) return fail(MESSAGES.price);
      rows.push({
        keys: read.values[index].map(normalizeName),
        price,
        stock: Math.max(0, Math.trunc(Number(variant.stock) || 0)),
      });
    }
    const combinations = new Set(rows.map((row) => row.keys.join('\n')));
    const expected = dimensions.reduce((n, item) => n * item.values.size, 1);
    // Odell ofrece todas las combinaciones: con huecos vendería de más.
    if (combinations.size !== rows.length || rows.length !== expected) {
      return fail(MESSAGES.incomplete);
    }

    const problem = dimensions
      .map((item) => this.problem(item))
      .find((message) => message);
    if (problem) return fail(problem);

    // Desde acá no falla: recién ahora se suma lo que falte en Ajustes.
    const optionIds = dimensions.map((item) =>
      item.isColor ? this.colorIds(item) : this.characteristicIds(item),
    );
    const order = dimensions
      .map((_, index) => index)
      .sort(
        (a, b) => Number(dimensions[a].isColor) - Number(dimensions[b].isColor),
      );
    const price = mostCommonPrice(rows);
    const variantPrices = priceExceptions(rows, price, order).map(
      (entry): VariantPrice => ({
        price: entry.price,
        options: entry.options.map(({ dimension, keys }) => ({
          characteristicId: optionIds[dimension].characteristicId,
          optionIds: keys.map((key) => optionIds[dimension].ids.get(key)!),
        })),
      }),
    );
    return {
      ok: true,
      variants: {
        price,
        characteristics: order.map((index) => ({
          characteristicId: optionIds[index].characteristicId,
          optionIds: [...optionIds[index].ids.values()],
          separatesStock: true,
        })),
        ...(variantPrices.length ? { variantPrices } : {}),
        variantStock: rows
          .filter((row) => row.stock > 0)
          .map((row) => ({
            options: order.map((index) => ({
              characteristicId: optionIds[index].characteristicId,
              optionId: optionIds[index].ids.get(row.keys[index])!,
            })),
            quantity: row.stock,
          })),
      },
      detail: order
        .map(
          (index) =>
            `${dimensions[index].name}: ${[...dimensions[index].values.values()].join(', ')}`,
        )
        .join(' · '),
    };
  }

  /** Por qué no se puede usar la característica, sin cambiar nada. */
  private problem(dimension: Dimension): string | null {
    if (dimension.isColor) {
      const unknown = [...dimension.values].find(
        ([key]) =>
          !findColor(this.context.colors, key) &&
          !findColor(DEFAULT_COLOR_CATALOG, key),
      );
      return unknown
        ? `El color «${unknown[1]}» no está en el dashboard. Cargalo en Ajustes y probá de nuevo.`
        : null;
    }
    const existing = findCharacteristic(
      this.context.characteristics,
      dimension.name,
    );
    return existing && !(existing.forProducts && existing.chosenOnSale)
      ? `En Ajustes, marcá «${existing.name}» para productos y «Se elige al vender», y probá de nuevo.`
      : null;
  }

  private colorIds(dimension: Dimension) {
    const ids = new Map<string, string>();
    for (const key of dimension.values.keys()) {
      let color = findColor(this.context.colors, key);
      if (!color) {
        const { name, hex } = findColor(DEFAULT_COLOR_CATALOG, key)!;
        color = { id: this.nextId('clr', this.context.colors), name, hex };
        this.context.colors.push(color);
        this.added.push(`Color: ${name}`);
      }
      ids.set(key, color.id);
    }
    return { characteristicId: COLOR_CHARACTERISTIC_ID, ids };
  }

  private characteristicIds(dimension: Dimension) {
    const { characteristics } = this.context;
    let characteristic = findCharacteristic(characteristics, dimension.name);
    if (!characteristic) {
      characteristic = {
        id: this.nextId('chr', characteristics),
        name: dimension.name,
        options: [],
        forSupplies: true,
        forProducts: true,
        chosenOnSale: true,
        createdAt: this.now,
      };
      characteristics.push(characteristic);
    }
    const ids = new Map<string, string>();
    for (const [key, label] of dimension.values) {
      let option = findOption(characteristic, key);
      if (!option) {
        option = { id: `opt-${randomUUID().slice(0, 8)}`, label };
        characteristic.options = [...characteristic.options, option];
        this.added.push(`${characteristic.name}: ${label}`);
      }
      ids.set(key, option.id);
    }
    return { characteristicId: characteristic.id, ids };
  }
}

/** Lo elegido en cada variante, en su orden; null si alguna no está en Odell. */
export function storeVariantSelections(
  product: TiendanubeProduct,
  context: VariantContext,
  language = 'es',
): OptionRef[][] | null {
  const read = readVariants(product, language);
  if (!read) return null;
  const selections: OptionRef[][] = [];
  for (const row of read.values) {
    const selection: OptionRef[] = [];
    for (const [index, value] of row.entries()) {
      const key = normalizeName(value);
      const isColor = isColorName(read.names[index]);
      const characteristic = isColor
        ? undefined
        : findCharacteristic(context.characteristics, read.names[index]);
      const optionId = isColor
        ? findColor(context.colors, key)?.id
        : characteristic && findOption(characteristic, key)?.id;
      if (!optionId) return null;
      selection.push({
        characteristicId: characteristic?.id ?? COLOR_CHARACTERISTIC_ID,
        optionId,
      });
    }
    selections.push(selection);
  }
  return selections;
}

function findColor(
  colors: ColorConfig[],
  key: string,
): ColorConfig | undefined {
  return colors.find((color) => normalizeName(color.name) === key);
}

function findCharacteristic(
  characteristics: Characteristic[],
  name: string,
): Characteristic | undefined {
  const key = normalizeName(name);
  return characteristics.find((item) => normalizeName(item.name) === key);
}

function findOption(characteristic: Characteristic, key: string) {
  return characteristic.options.find(
    (option) => normalizeName(option.label) === key,
  );
}

/** El más repetido; si empatan, el más bajo. */
function mostCommonPrice(rows: Row[]): number {
  const count = (price: number) =>
    rows.filter((row) => row.price === price).length;
  return rows
    .map((row) => row.price)
    .reduce((best, price) => {
      const difference = count(price) - count(best);
      return difference > 0 || (difference === 0 && price < best)
        ? price
        : best;
    });
}

interface PriceException {
  price: number;
  options: { dimension: number; keys: string[] }[];
}

/**
 * Excepciones al precio general, lo más agrupadas posible: «XL y XXL» antes
 * que una por combinación. Cada combinación queda en un solo precio.
 */
function priceExceptions(
  rows: Row[],
  general: number,
  order: number[],
): PriceException[] {
  const result: PriceException[] = [];
  const prices = [...new Set(rows.map((row) => row.price))]
    .filter((price) => price !== general)
    .sort((a, b) => a - b);
  for (const price of prices) {
    let pending = rows.filter((row) => row.price === price);
    for (const dimension of order) {
      const keys = [...new Set(pending.map((row) => row.keys[dimension]))]
        // Toda la opción vale lo mismo, en todas sus combinaciones.
        .filter((key) =>
          rows.every(
            (row) => row.keys[dimension] !== key || row.price === price,
          ),
        );
      if (!keys.length) continue;
      result.push({ price, options: [{ dimension, keys }] });
      pending = pending.filter((row) => !keys.includes(row.keys[dimension]));
    }
    // Lo que queda: se juntan las que solo cambian en la primera dimensión.
    const [first, ...others] = order;
    const groups = new Map<string, Row[]>();
    for (const row of pending) {
      const key = others.map((index) => row.keys[index]).join('\n');
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    for (const group of groups.values()) {
      result.push({
        price,
        options: [
          { dimension: first, keys: group.map((row) => row.keys[first]) },
          ...others.map((dimension) => ({
            dimension,
            keys: [group[0].keys[dimension]],
          })),
        ],
      });
    }
  }
  return result;
}
