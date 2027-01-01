/**
 * Cuánto cambian el costo y el precio calculado según lo elegido, cuando la
 * receta usa un insumo «todos los talles» (§31). Espejo de
 * backend/src/products/supply-pricing.util.ts, para el producto sin guardar.
 */
import {
  EstampadoSupplyLine,
  OptionRef,
  Product,
  ProductCharacteristic,
  SupplyPricingEntry,
} from '../../core/models';
import { supplyPriceItems } from './price-items.util';
import {
  COLOR_CHARACTERISTIC_ID,
  saleCharacteristics,
  selectionLabel,
  variantPrice,
  variantUnitCost,
} from './product-variants.util';
import { supplyCostFromValue, supplyLinesValue } from './supply-line-value.util';
import { SupplyCatalog, resolveSupplyLine } from './variant-supply.util';

/** La receta con el insumo de lo elegido; si ese talle falta, queda el de la receta. */
export function suppliesForSelection(
  lines: readonly EstampadoSupplyLine[],
  selection: readonly OptionRef[] | undefined,
  catalog: SupplyCatalog,
): EstampadoSupplyLine[] {
  return lines.map((line) => {
    const recipe = catalog.supplies.find((item) => item.id === line.supplyId);
    if (!recipe) return line;
    const { supply } = resolveSupplyLine(line, recipe, selection, catalog);
    return supply && supply.id !== line.supplyId
      ? { ...line, supplyId: supply.id }
      : line;
  });
}

/** Solo las elecciones que cambian algo respecto del insumo de la receta. */
export function supplyPricing(
  product: {
    characteristics?: ProductCharacteristic[];
    supplies?: readonly EstampadoSupplyLine[];
    /** Con precio fijo el fijo es final: solo cambia el costo (§16.1.1). */
    fixedPrice: boolean;
  },
  catalog: SupplyCatalog,
  errorMarginPercent: number,
): SupplyPricingEntry[] {
  const lines = (product.supplies ?? []).filter((line) => !line.fixed);
  const recipes = lines.flatMap(
    (line) => catalog.supplies.find((item) => item.id === line.supplyId) ?? [],
  );
  const dimensions = saleCharacteristics(
    product,
    catalog.characteristics,
    catalog.colors,
  ).filter((item) =>
    item.id === COLOR_CHARACTERISTIC_ID
      ? recipes.length > 0
      : recipes.some((recipe) =>
          recipe.characteristics?.some(
            (value) => value.characteristicId === item.id,
          ),
        ),
  );
  if (!dimensions.length) return [];

  const unitPriceOf = (id: string) =>
    Number(catalog.supplies.find((item) => item.id === id)?.unitPrice) || 0;
  const totals = (items: EstampadoSupplyLine[]) => ({
    cost: supplyCostFromValue(
      supplyLinesValue(items, unitPriceOf),
      errorMarginPercent,
    ),
    price: supplyPriceItems(items, unitPriceOf, errorMarginPercent).total,
  });
  const base = totals(lines);

  let selections: OptionRef[][] = [[]];
  for (const { id, options } of dimensions) {
    selections = selections.flatMap((selection) =>
      options.map((option) => [
        ...selection,
        { characteristicId: id, optionId: option.id },
      ]),
    );
  }
  let entries = selections.flatMap((options) => {
    const own = totals(suppliesForSelection(lines, options, catalog));
    const cost = own.cost - base.cost;
    const price = product.fixedPrice ? 0 : own.price - base.price;
    return cost || price ? [{ options, cost, price }] : [];
  });
  for (const { id, options } of dimensions) {
    entries = collapse(entries, id, options.length);
  }
  return entries;
}

/** Si todas las opciones de una característica dan lo mismo, no la nombra. */
function collapse(
  entries: SupplyPricingEntry[],
  characteristicId: string,
  optionCount: number,
): SupplyPricingEntry[] {
  const groups = new Map<string, SupplyPricingEntry[]>();
  for (const entry of entries) {
    const rest = entry.options
      .filter((ref) => ref.characteristicId !== characteristicId)
      .map((ref) => `${ref.characteristicId}:${ref.optionId}`);
    const key = [...rest, entry.cost, entry.price].join('|');
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups.values()].flatMap((group) => {
    const rest = group[0].options.filter(
      (ref) => ref.characteristicId !== characteristicId,
    );
    return group.length === optionCount && rest.length
      ? [{ ...group[0], options: rest }]
      : group;
  });
}

export interface VariantPriceRow {
  label: string;
  cost: number;
  price: number;
}

/**
 * Costo y precio de cada opción, juntando las que dan lo mismo. Vacío si el
 * insumo no cambia nada.
 */
export function variantPriceRows(
  product: Pick<
    Product,
    'characteristics' | 'cost' | 'price' | 'variantPrices' | 'supplyPricing'
  >,
  catalog: Pick<SupplyCatalog, 'characteristics' | 'colors'>,
  salePriceOf: (listPrice: number) => number,
): VariantPriceRow[] {
  if (!product.supplyPricing?.length) return [];
  const used = new Set(
    [...product.supplyPricing, ...(product.variantPrices ?? [])].flatMap(
      (entry) => entry.options.map((option) => option.characteristicId),
    ),
  );
  let selections: OptionRef[][] = [[]];
  for (const item of saleCharacteristics(
    product,
    catalog.characteristics,
    catalog.colors,
  )) {
    if (!used.has(item.id)) continue;
    selections = selections.flatMap((selection) =>
      item.options.map((option) => [
        ...selection,
        { characteristicId: item.id, optionId: option.id },
      ]),
    );
  }
  const rows = new Map<string, VariantPriceRow>();
  for (const selection of selections) {
    const cost = variantUnitCost(product, selection);
    const price = salePriceOf(variantPrice(product, selection));
    const label = selectionLabel(
      selection,
      catalog.characteristics,
      catalog.colors,
    );
    const key = `${cost}|${price}`;
    const row = rows.get(key);
    rows.set(key, {
      cost,
      price,
      label: row ? `${row.label}, ${label}` : label,
    });
  }
  return [...rows.values()];
}
