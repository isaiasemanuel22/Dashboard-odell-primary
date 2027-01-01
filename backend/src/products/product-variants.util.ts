/**
 * Características de un producto (§31): configuración, elección, precio y stock
 * por opción. Es el único lugar que escribe `product.stock` al mover unidades.
 */
import { BadRequestException } from '@nestjs/common';
import {
  Characteristic,
  ColorConfig,
  OptionRef,
  ProductCharacteristic,
  SelectedCharacteristic,
  SupplyPricingEntry,
  VariantPrice,
  VariantStockCell,
  ProductStockOverview,
} from '../common/interfaces';
import { productSalePrice } from '../common/utils/product-discount.util';

export const COLOR_CHARACTERISTIC_ID = 'color';

export interface VariantContext {
  characteristics: Characteristic[];
  colors: ColorConfig[];
}

export interface VariantProduct {
  characteristics?: ProductCharacteristic[];
  variantStock?: VariantStockCell[];
  variantPrices?: VariantPrice[];
  stock?: number;
}

export interface VariantPriced {
  price: number;
  discountPercent?: number | null;
  discountAmount?: number | null;
  variantPrices?: VariantPrice[];
  /** Lo que cambia el insumo de cada talle (lo agrega el calculador). */
  supplyPricing?: SupplyPricingEntry[];
}

export interface VariantReservation {
  selection?: OptionRef[];
  quantity: number;
}

export type VariantAvailability = ProductStockOverview & {
  options: OptionRef[];
};

function units(value: unknown): number {
  return Math.max(0, Math.trunc(Number(value) || 0));
}

export function selectionKey(selection?: OptionRef[]): string {
  return (selection ?? [])
    .map((ref) => `${ref.characteristicId}:${ref.optionId}`)
    .sort()
    .join('|');
}

/** «Remera Messi · M · Negro». El `productName` guardado no cambia. */
export function lineDisplayName(item: {
  productName: string;
  characteristics?: { label: string }[];
}): string {
  return [
    item.productName,
    ...(item.characteristics ?? []).map((entry) => entry.label),
  ].join(' · ');
}

/** El color siempre se elige; el resto según Ajustes. */
export function isChosenOnSale(id: string, context: VariantContext): boolean {
  return (
    id === COLOR_CHARACTERISTIC_ID ||
    context.characteristics.some((item) => item.id === id && item.chosenOnSale)
  );
}

export function stockDimensions(
  product: VariantProduct,
  context: VariantContext,
): ProductCharacteristic[] {
  return (product.characteristics ?? []).filter(
    (item) =>
      item.separatesStock && isChosenOnSale(item.characteristicId, context),
  );
}

/** Falso si la opción difiere de la elegida; lo no elegido no filtra. */
export function matchesSelection(
  options: OptionRef[],
  selection?: OptionRef[],
): boolean {
  return options.every((ref) => {
    const chosen = selection?.find(
      (item) => item.characteristicId === ref.characteristicId,
    );
    return !chosen || chosen.optionId === ref.optionId;
  });
}

/** true si la elección alcanza para saber de qué celda sale. */
export function isCompleteSelection(
  product: VariantProduct,
  selection: OptionRef[] | undefined,
  context: VariantContext,
): boolean {
  return stockDimensions(product, context).every((dimension) =>
    selection?.some(
      (ref) => ref.characteristicId === dimension.characteristicId,
    ),
  );
}

/**
 * Todas las combinaciones que separan stock, en el orden de la configuración.
 * `product.stock` es el total: si las celdas guardadas no coinciden (cambió
 * Ajustes), la diferencia se acomoda en orden.
 */
export function variantCells(
  product: VariantProduct,
  context: VariantContext,
): VariantStockCell[] {
  const dimensions = stockDimensions(product, context);
  if (!dimensions.length) return [];
  let combos: OptionRef[][] = [[]];
  for (const dimension of dimensions) {
    combos = combos.flatMap((combo) =>
      dimension.optionIds.map((optionId) => [
        ...combo,
        { characteristicId: dimension.characteristicId, optionId },
      ]),
    );
  }
  const cells = combos.map((options) => ({ options, quantity: 0 }));
  const byKey = new Map(
    cells.map((cell) => [selectionKey(cell.options), cell]),
  );
  for (const stored of product.variantStock ?? []) {
    const options = dimensions.map((dimension) => {
      const value = stored.options.find(
        (ref) => ref.characteristicId === dimension.characteristicId,
      )?.optionId;
      return {
        characteristicId: dimension.characteristicId,
        optionId:
          value && dimension.optionIds.includes(value)
            ? value
            : dimension.optionIds[0],
      };
    });
    const cell = byKey.get(selectionKey(options));
    if (cell) cell.quantity += units(stored.quantity);
  }

  if (product.stock !== undefined && cells.length) {
    let difference =
      units(product.stock) -
      cells.reduce((sum, cell) => sum + cell.quantity, 0);
    if (difference > 0) cells[0].quantity += difference;
    for (const cell of cells) {
      if (difference >= 0) break;
      const take = Math.min(cell.quantity, -difference);
      cell.quantity -= take;
      difference += take;
    }
  }
  return cells;
}

export function physicalStockFor(
  product: VariantProduct,
  selection: OptionRef[] | undefined,
  context: VariantContext,
): number {
  if (!stockDimensions(product, context).length) return product.stock ?? 0;
  return variantCells(product, context)
    .filter((cell) => matchesSelection(cell.options, selection))
    .reduce((sum, cell) => sum + cell.quantity, 0);
}

/**
 * Físico, reservado y disponible por celda. Las reservas sin elección completa
 * (líneas viejas) se reparten en orden donde haya disponible.
 */
export function variantAvailability(
  product: VariantProduct,
  context: VariantContext,
  reservations: VariantReservation[],
): VariantAvailability[] {
  const rows = variantCells(product, context).map((cell) => ({
    options: cell.options,
    physical: cell.quantity,
    reserved: 0,
    available: cell.quantity,
  }));
  const reserve = (row: VariantAvailability, quantity: number) => {
    row.reserved += quantity;
    row.available = Math.max(row.physical - row.reserved, 0);
  };
  const ordered = [...reservations].sort(
    (a, b) =>
      Number(isCompleteSelection(product, b.selection, context)) -
      Number(isCompleteSelection(product, a.selection, context)),
  );
  for (const reservation of ordered) {
    let pending = units(reservation.quantity);
    const matching = rows.filter((row) =>
      matchesSelection(row.options, reservation.selection),
    );
    for (const row of matching) {
      const take = Math.min(pending, row.available);
      if (take <= 0) continue;
      reserve(row, take);
      pending -= take;
    }
    const first = matching[0] ?? rows[0];
    if (pending > 0 && first) reserve(first, pending);
  }
  return rows;
}

/**
 * Suma o resta stock terminado. Con celdas: resta primero de las disponibles,
 * en orden, y suma a la primera que coincide.
 */
export function moveStock(
  product: VariantProduct,
  selection: OptionRef[] | undefined,
  delta: number,
  context: VariantContext,
  reservations: VariantReservation[] = [],
): void {
  if (!stockDimensions(product, context).length) {
    product.stock = Math.max(0, (product.stock ?? 0) + delta);
    return;
  }
  const cells = variantCells(product, context);
  let matching = cells.filter((cell) =>
    matchesSelection(cell.options, selection),
  );
  if (!matching.length) matching = cells;

  if (delta > 0) {
    matching[0].quantity += delta;
  } else {
    let pending = -delta;
    const free = new Map(
      variantAvailability(product, context, reservations).map((row) => [
        selectionKey(row.options),
        row.available,
      ]),
    );
    const take = (cell: VariantStockCell, limit: number) => {
      const amount = Math.min(pending, limit, cell.quantity);
      cell.quantity -= amount;
      pending -= amount;
    };
    for (const cell of matching) {
      take(cell, free.get(selectionKey(cell.options)) ?? 0);
    }
    for (const cell of matching) take(cell, cell.quantity);
  }

  product.variantStock = cells.filter((cell) => cell.quantity > 0);
  product.stock = cells.reduce((sum, cell) => sum + cell.quantity, 0);
}

/** Lo que cambian costo y precio por el insumo de lo elegido (§31). */
export function supplyPricingFor(
  entries: SupplyPricingEntry[] | undefined,
  selection?: OptionRef[],
): { cost: number; price: number } {
  const entry = entries?.find(({ options }) =>
    options.every((option) =>
      selection?.some(
        (ref) =>
          ref.characteristicId === option.characteristicId &&
          ref.optionId === option.optionId,
      ),
    ),
  );
  return { cost: entry?.cost ?? 0, price: entry?.price ?? 0 };
}

/**
 * Precio de lista para lo elegido: gana la excepción más específica; sin
 * excepción, el general más la diferencia del insumo de ese talle.
 */
export function priceForSelection(
  product: VariantPriced,
  selection?: OptionRef[],
): number {
  let best: VariantPrice | undefined;
  for (const entry of product.variantPrices ?? []) {
    const applies = entry.options.every((option) =>
      selection?.some(
        (ref) =>
          ref.characteristicId === option.characteristicId &&
          option.optionIds.includes(ref.optionId),
      ),
    );
    if (applies && (!best || entry.options.length > best.options.length)) {
      best = entry;
    }
  }
  if (best) return best.price;
  if (!(product.price > 0)) return product.price;
  const { price } = supplyPricingFor(product.supplyPricing, selection);
  return Math.max(0, product.price + price);
}

/** Precio de venta de lo elegido: con el descuento propio del producto. */
export function salePriceForSelection(
  product: VariantPriced,
  selection?: OptionRef[],
): number {
  return productSalePrice({
    price: priceForSelection(product, selection),
    discountPercent: product.discountPercent,
    discountAmount: product.discountAmount,
  });
}

function characteristicName(id: string, context: VariantContext): string {
  if (id === COLOR_CHARACTERISTIC_ID) return 'Color';
  return context.characteristics.find((item) => item.id === id)?.name ?? id;
}

function sourceOptions(
  id: string,
  context: VariantContext,
): { id: string; label: string }[] {
  if (id === COLOR_CHARACTERISTIC_ID) {
    return context.colors.map((color) => ({
      id: color.id,
      label: color.name,
    }));
  }
  return context.characteristics.find((item) => item.id === id)?.options ?? [];
}

/** Valida y completa lo elegido en una línea. */
export function resolveSelection(
  product: VariantProduct & { name: string },
  incoming: OptionRef[] | undefined,
  context: VariantContext,
  line: number,
): SelectedCharacteristic[] | undefined {
  const result: SelectedCharacteristic[] = [];
  // El orden de Ajustes, con Color al final: el nombre sale igual en todos lados.
  const position = (id: string) => {
    const index = context.characteristics.findIndex((item) => item.id === id);
    return index < 0 ? context.characteristics.length : index;
  };
  const configs = [...(product.characteristics ?? [])].sort(
    (a, b) => position(a.characteristicId) - position(b.characteristicId),
  );
  for (const config of configs) {
    const id = config.characteristicId;
    if (!isChosenOnSale(id, context)) continue;
    const name = characteristicName(id, context);
    const lower = name.toLocaleLowerCase('es');
    const optionId =
      incoming?.find((ref) => ref.characteristicId === id)?.optionId ??
      (config.optionIds.length === 1 ? config.optionIds[0] : undefined);
    if (!optionId) {
      throw new BadRequestException(
        `Línea ${line}: elegí ${lower} de «${product.name}»`,
      );
    }
    if (!config.optionIds.includes(optionId)) {
      throw new BadRequestException(
        `Línea ${line}: ese ${lower} no se vende en «${product.name}»`,
      );
    }
    result.push({
      characteristicId: id,
      optionId,
      name,
      label:
        sourceOptions(id, context).find((option) => option.id === optionId)
          ?.label ?? optionId,
    });
  }
  return result.length ? result : undefined;
}

export interface VariantConfigInput {
  /** Combo o producto armado con piezas. */
  composite: boolean;
  /** undefined = no vino en el pedido: se conserva lo guardado. */
  characteristics?: ProductCharacteristic[] | null;
  variantStock?: VariantStockCell[] | null;
  variantPrices?: VariantPrice[] | null;
  /** Stock que se usa si nada separa stock. */
  plainStock: number;
  /** El pedido trae stock; si no, `plainStock` es el guardado. */
  plainStockSent?: boolean;
  previous?: VariantProduct;
  /** Elecciones de líneas de pedidos abiertos de este producto. */
  openSelections?: OptionRef[][];
}

export interface VariantConfig {
  characteristics?: ProductCharacteristic[];
  variantStock?: VariantStockCell[];
  variantPrices?: VariantPrice[];
  stock: number;
}

export function normalizeProductVariants(
  input: VariantConfigInput,
  context: VariantContext,
): VariantConfig {
  const previous = input.previous;
  const changed = input.characteristics !== undefined;
  const source = changed
    ? (input.characteristics ?? [])
    : (previous?.characteristics ?? []);

  if (input.composite && source.length) {
    throw new BadRequestException(
      'Un combo o un producto con piezas no puede tener características',
    );
  }

  const characteristics = changed
    ? validateCharacteristics(source, context)
    : source;
  if (changed && previous) {
    assertRemovable(
      previous,
      characteristics,
      input.openSelections ?? [],
      context,
    );
  }

  // El stock de lo que se saca no se guarda (el formulario lo confirma).
  const separated = !!previous && stockDimensions(previous, context).length > 0;
  const kept = separated
    ? variantCells(previous, context).filter((cell) =>
        cell.options.every((ref) =>
          characteristics.some(
            (item) =>
              item.characteristicId === ref.characteristicId &&
              item.optionIds.includes(ref.optionId),
          ),
        ),
      )
    : [];
  const keptStock = kept.reduce((sum, cell) => sum + cell.quantity, 0);
  const plainStock = units(
    separated && !input.plainStockSent ? keptStock : input.plainStock,
  );

  if (!characteristics.length) {
    return { stock: plainStock };
  }

  const variantPrices =
    input.variantPrices !== undefined
      ? validatePrices(input.variantPrices ?? [], characteristics, context)
      : prunePrices(previous?.variantPrices ?? [], characteristics);
  const prices = variantPrices.length ? variantPrices : undefined;

  const dimensions = stockDimensions({ characteristics }, context);
  if (!dimensions.length) {
    return {
      characteristics,
      variantPrices: prices,
      stock: plainStock,
    };
  }

  const cells =
    input.variantStock !== undefined
      ? validateCells(input.variantStock ?? [], dimensions)
      : variantCells(
          {
            characteristics,
            variantStock: separated ? kept : previous?.variantStock,
            stock: separated
              ? keptStock
              : previous
                ? units(previous.stock)
                : undefined,
          },
          context,
        );
  const variantStock = cells.filter((cell) => cell.quantity > 0);
  return {
    characteristics,
    variantStock,
    variantPrices: prices,
    stock: variantStock.reduce((sum, cell) => sum + cell.quantity, 0),
  };
}

function validateCharacteristics(
  source: ProductCharacteristic[],
  context: VariantContext,
): ProductCharacteristic[] {
  const seen = new Set<string>();
  return source.map((item) => {
    const id = item.characteristicId;
    const isColor = id === COLOR_CHARACTERISTIC_ID;
    const known = context.characteristics.find((entry) => entry.id === id);
    if (!isColor && !known?.forProducts) {
      throw new BadRequestException(
        'Esa característica no existe o no es de productos',
      );
    }
    const name = characteristicName(id, context);
    if (seen.has(id)) {
      throw new BadRequestException(`«${name}» está repetida`);
    }
    seen.add(id);
    const ids = item.optionIds ?? [];
    if (!ids.length) {
      throw new BadRequestException(`Marcá al menos una opción de «${name}»`);
    }
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(`Hay opciones repetidas en «${name}»`);
    }
    const options = sourceOptions(id, context).map((option) => option.id);
    if (ids.some((optionId) => !options.includes(optionId))) {
      throw new BadRequestException(
        `Hay una opción de «${name}» que no existe`,
      );
    }
    return {
      characteristicId: id,
      optionIds: options.filter((optionId) => ids.includes(optionId)),
      separatesStock:
        item.separatesStock === true && isChosenOnSale(id, context),
      ...(item.allOptions != null ? { allOptions: item.allOptions } : {}),
    };
  });
}

function assertRemovable(
  previous: VariantProduct,
  next: ProductCharacteristic[],
  openSelections: OptionRef[][],
  context: VariantContext,
): void {
  for (const config of previous.characteristics ?? []) {
    const kept = next.find(
      (item) => item.characteristicId === config.characteristicId,
    );
    for (const optionId of config.optionIds) {
      if (kept?.optionIds.includes(optionId)) continue;
      const matches = (ref: OptionRef) =>
        ref.characteristicId === config.characteristicId &&
        ref.optionId === optionId;
      if (openSelections.some((selection) => selection.some(matches))) {
        const label =
          sourceOptions(config.characteristicId, context).find(
            (option) => option.id === optionId,
          )?.label ?? optionId;
        throw new BadRequestException(
          `No se puede sacar «${label}»: está en pedidos abiertos`,
        );
      }
    }
  }
}

function validateCells(
  cells: VariantStockCell[],
  dimensions: ProductCharacteristic[],
): VariantStockCell[] {
  const seen = new Set<string>();
  return cells.map((cell) => {
    const valid =
      cell.options.length === dimensions.length &&
      dimensions.every((dimension) =>
        cell.options.some(
          (ref) =>
            ref.characteristicId === dimension.characteristicId &&
            dimension.optionIds.includes(ref.optionId),
        ),
      );
    if (!valid) {
      throw new BadRequestException(
        'El stock por opción no coincide con las opciones marcadas',
      );
    }
    const key = selectionKey(cell.options);
    if (seen.has(key)) {
      throw new BadRequestException('Hay un stock por opción repetido');
    }
    seen.add(key);
    const quantity = Number(cell.quantity);
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new BadRequestException(
        'El stock por opción tiene que ser un entero mayor o igual a 0',
      );
    }
    return {
      options: cell.options.map(({ characteristicId, optionId }) => ({
        characteristicId,
        optionId,
      })),
      quantity,
    };
  });
}

function validatePrices(
  prices: VariantPrice[],
  characteristics: ProductCharacteristic[],
  context: VariantContext,
): VariantPrice[] {
  return prices.map((entry) => {
    const price = Number(entry.price);
    if (!Number.isFinite(price) || price <= 0) {
      throw new BadRequestException(
        'El precio por opción tiene que ser mayor a 0',
      );
    }
    const seen = new Set<string>();
    const options = (entry.options ?? []).map((option) => {
      const config = characteristics.find(
        (item) => item.characteristicId === option.characteristicId,
      );
      if (
        !config ||
        seen.has(option.characteristicId) ||
        !isChosenOnSale(config.characteristicId, context) ||
        !option.optionIds?.length ||
        option.optionIds.some((id) => !config.optionIds.includes(id))
      ) {
        throw new BadRequestException(
          'El precio por opción usa opciones que no están marcadas',
        );
      }
      seen.add(option.characteristicId);
      return {
        characteristicId: option.characteristicId,
        optionIds: [...new Set(option.optionIds)],
      };
    });
    if (!options.length) {
      throw new BadRequestException(
        'Elegí a qué opciones aplica el precio por opción',
      );
    }
    return { options, price };
  });
}

/** Saca de las excepciones guardadas las opciones que ya no están marcadas. */
function prunePrices(
  prices: VariantPrice[],
  characteristics: ProductCharacteristic[],
): VariantPrice[] {
  return prices.flatMap((entry) => {
    const options = entry.options.map((option) => ({
      characteristicId: option.characteristicId,
      optionIds: option.optionIds.filter((id) =>
        characteristics
          .find((item) => item.characteristicId === option.characteristicId)
          ?.optionIds.includes(id),
      ),
    }));
    return options.every((option) => option.optionIds.length)
      ? [{ options, price: entry.price }]
      : [];
  });
}
