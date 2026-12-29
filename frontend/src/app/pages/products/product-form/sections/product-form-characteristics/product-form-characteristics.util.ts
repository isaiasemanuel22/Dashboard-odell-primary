import {
  Characteristic,
  OptionRef,
  ProductCharacteristic,
  VariantPrice,
  VariantStockEntry,
} from '../../../../../core/models';
import {
  COLOR_CHARACTERISTIC_ID,
  SaleCharacteristic,
} from '../../../../../shared/utils/product-variants.util';

export interface VariantFormValue {
  characteristics: ProductCharacteristic[];
  variantStock: VariantStockEntry[];
  variantPrices: VariantPrice[];
}

export interface StockCell {
  key: string;
  options: OptionRef[];
  /** Nombre accesible: «Stock Negro M». */
  aria: string;
  quantity: number;
  column: string;
}

export interface StockGrid {
  title: string;
  rowHeader: string;
  columns: string[];
  rows: { key: string; label: string; cells: StockCell[] }[];
}

/** «Solo informa»: no entra en stock ni en precios. */
export function isInfoOnly(
  characteristicId: string,
  catalog: readonly Characteristic[],
): boolean {
  return (
    catalog.find((item) => item.id === characteristicId)?.chosenOnSale === false
  );
}

/** De entrada separan stock el color y la primera que no sea color. */
export function separatesByDefault(
  characteristicId: string,
  current: readonly ProductCharacteristic[],
  catalog: readonly Characteristic[],
): boolean {
  if (characteristicId === COLOR_CHARACTERISTIC_ID) return true;
  if (isInfoOnly(characteristicId, catalog)) return false;
  return !current.some(
    (entry) =>
      entry.characteristicId !== COLOR_CHARACTERISTIC_ID &&
      !isInfoOnly(entry.characteristicId, catalog),
  );
}

export function separatingEntries(
  characteristics: readonly ProductCharacteristic[],
  catalog: readonly Characteristic[],
): ProductCharacteristic[] {
  return characteristics.filter(
    (entry) =>
      entry.separatesStock &&
      entry.optionIds.length > 0 &&
      !isInfoOnly(entry.characteristicId, catalog),
  );
}

export function cellKey(options: readonly OptionRef[]): string {
  return options
    .map((ref) => `${ref.characteristicId}:${ref.optionId}`)
    .sort()
    .join('|');
}

/**
 * Las celdas que corresponden a lo que hoy separa stock. Las demás quedan
 * guardadas en el formulario (por si se vuelve atrás) pero no se mandan.
 */
export function effectiveStock(
  stock: readonly VariantStockEntry[],
  separating: readonly ProductCharacteristic[],
): VariantStockEntry[] {
  if (!separating.length) return [];
  return stock.filter(
    (cell) =>
      cell.quantity > 0 &&
      cell.options.length === separating.length &&
      separating.every((entry) =>
        cell.options.some(
          (ref) =>
            ref.characteristicId === entry.characteristicId &&
            entry.optionIds.includes(ref.optionId),
        ),
      ),
  );
}

export function stockTotal(stock: readonly VariantStockEntry[]): number {
  return stock.reduce((sum, cell) => sum + cell.quantity, 0);
}

/** Junta las celdas sin una característica, sumando cantidades. */
export function dropFromStock(
  stock: readonly VariantStockEntry[],
  characteristicId: string,
): VariantStockEntry[] {
  const merged = new Map<string, VariantStockEntry>();
  for (const cell of stock) {
    const options = cell.options.filter(
      (ref) => ref.characteristicId !== characteristicId,
    );
    if (!options.length) continue;
    const key = cellKey(options);
    merged.set(key, {
      options,
      quantity: (merged.get(key)?.quantity ?? 0) + cell.quantity,
    });
  }
  return [...merged.values()];
}

export function setCell(
  stock: readonly VariantStockEntry[],
  options: OptionRef[],
  quantity: number,
): VariantStockEntry[] {
  const key = cellKey(options);
  return [
    ...stock.filter((cell) => cellKey(cell.options) !== key),
    ...(quantity > 0 ? [{ options, quantity }] : []),
  ];
}

/** La excepción recortada a lo que se vende; null si ya no aplica a nada. */
export function effectivePrice(
  exception: VariantPrice,
  characteristics: readonly ProductCharacteristic[],
  catalog: readonly Characteristic[],
): VariantPrice | null {
  const options = exception.options.map((entry) => {
    const own = isInfoOnly(entry.characteristicId, catalog)
      ? undefined
      : characteristics.find(
          (item) => item.characteristicId === entry.characteristicId,
        );
    return {
      characteristicId: entry.characteristicId,
      optionIds: entry.optionIds.filter((id) => own?.optionIds.includes(id)),
    };
  });
  if (!options.length || options.some((entry) => !entry.optionIds.length)) {
    return null;
  }
  return { options, price: exception.price };
}

export function effectivePrices(
  prices: readonly VariantPrice[],
  characteristics: readonly ProductCharacteristic[],
  catalog: readonly Characteristic[],
): VariantPrice[] {
  return prices.flatMap((item) => {
    const next = effectivePrice(item, characteristics, catalog);
    return next ? [next] : [];
  });
}

/** Lo que se manda al guardar. */
export function variantPayload(
  value: VariantFormValue,
  catalog: readonly Characteristic[],
): VariantFormValue {
  const characteristics = value.characteristics.map((entry) => ({
    characteristicId: entry.characteristicId,
    optionIds: [...entry.optionIds],
    separatesStock:
      entry.separatesStock && !isInfoOnly(entry.characteristicId, catalog),
    ...(entry.allOptions != null ? { allOptions: entry.allOptions } : {}),
  }));
  return {
    characteristics,
    variantStock: effectiveStock(
      value.variantStock,
      separatingEntries(characteristics, catalog),
    ),
    variantPrices: effectivePrices(
      value.variantPrices,
      characteristics,
      catalog,
    ),
  };
}

/** Columnas: la que tenga más opciones; filas: las combinaciones del resto. */
export function buildStockGrid(
  separating: readonly ProductCharacteristic[],
  sale: readonly SaleCharacteristic[],
  stock: readonly VariantStockEntry[],
): StockGrid | null {
  const dims = separating.flatMap((entry) => {
    const found = sale.find((item) => item.id === entry.characteristicId);
    return found ? [found] : [];
  });
  if (!dims.length || dims.length !== separating.length) return null;
  const columns = dims.reduce((best, item) =>
    item.options.length > best.options.length ? item : best,
  );
  const rest = dims.filter((item) => item !== columns);
  let combos: { refs: OptionRef[]; labels: string[] }[] = [
    { refs: [], labels: [] },
  ];
  for (const item of rest) {
    combos = combos.flatMap((combo) =>
      item.options.map((option) => ({
        refs: [
          ...combo.refs,
          { characteristicId: item.id, optionId: option.id },
        ],
        labels: [...combo.labels, option.label],
      })),
    );
  }
  const quantities = new Map(
    stock.map((cell) => [cellKey(cell.options), cell.quantity]),
  );
  const names = [columns, ...rest].map((item) => item.name.toLowerCase());
  return {
    title: `Stock terminado por ${joinWithAnd(names)}`,
    rowHeader: rest.map((item) => item.name).join(' · '),
    columns: columns.options.map((option) => option.label),
    rows: combos.map((combo) => ({
      key: cellKey(combo.refs),
      label: combo.labels.join(' · '),
      cells: columns.options.map((option) => {
        const options = [
          ...combo.refs,
          { characteristicId: columns.id, optionId: option.id },
        ];
        const key = cellKey(options);
        return {
          key,
          options,
          aria: ['Stock', ...combo.labels, option.label].join(' '),
          quantity: quantities.get(key) ?? 0,
          column: option.label,
        };
      }),
    })),
  };
}

/** «talle», «talle y color», «talle, color y tela». */
export function joinWithAnd(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}
