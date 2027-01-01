/**
 * Cuánto cambian el costo y el precio calculado según lo elegido, cuando la
 * receta usa un insumo «todos los talles» (§31): cada talle toma el precio de
 * su propio insumo. Mismo cálculo que
 * frontend/src/app/shared/utils/variant-supply-pricing.util.ts.
 */
import {
  EstampadoSupplyLine,
  OptionRef,
  ProductCharacteristic,
  Supply,
  SupplyPricingEntry,
} from '../common/interfaces';
import { resolveSupplyLine } from '../print-jobs/variant-supply.util';
import { supplyPriceItems } from './price-items.util';
import {
  COLOR_CHARACTERISTIC_ID,
  VariantContext,
  isChosenOnSale,
} from './product-variants.util';
import {
  supplyCostFromValue,
  supplyLinesValue,
} from './supply-line-value.util';

export interface SupplyPricingInput {
  characteristics?: ProductCharacteristic[];
  supplies?: EstampadoSupplyLine[];
  /** Con precio fijo el fijo es final: solo cambia el costo (§16.1.1). */
  fixedPrice: boolean;
}

export interface SupplyPricingContext extends VariantContext {
  supplies: Supply[];
  errorMarginPercent: number;
}

/** La receta con el insumo de lo elegido; si ese talle falta, queda el de la receta. */
export function suppliesForSelection(
  lines: readonly EstampadoSupplyLine[],
  selection: OptionRef[] | undefined,
  context: SupplyPricingContext,
): EstampadoSupplyLine[] {
  return lines.map((line) => {
    const recipe = context.supplies.find((item) => item.id === line.supplyId);
    if (!recipe) return line;
    const { supply } = resolveSupplyLine(line, recipe, selection, context);
    return supply && supply.id !== line.supplyId
      ? { ...line, supplyId: supply.id }
      : line;
  });
}

/** Solo las elecciones que cambian algo respecto del insumo de la receta. */
export function supplyPricing(
  product: SupplyPricingInput,
  context: SupplyPricingContext,
): SupplyPricingEntry[] {
  const lines = (product.supplies ?? []).filter((line) => !line.fixed);
  const recipes = lines.flatMap(
    (line) => context.supplies.find((item) => item.id === line.supplyId) ?? [],
  );
  const dimensions = (product.characteristics ?? []).filter(
    ({ characteristicId: id, optionIds }) =>
      optionIds.length > 0 &&
      isChosenOnSale(id, context) &&
      (id === COLOR_CHARACTERISTIC_ID
        ? recipes.length > 0
        : recipes.some((recipe) =>
            recipe.characteristics?.some(
              (value) => value.characteristicId === id,
            ),
          )),
  );
  if (!dimensions.length) return [];

  const unitPriceOf = (id: string) =>
    Number(context.supplies.find((item) => item.id === id)?.unitPrice) || 0;
  const totals = (items: EstampadoSupplyLine[]) => ({
    cost: supplyCostFromValue(
      supplyLinesValue(items, unitPriceOf),
      context.errorMarginPercent,
    ),
    price: supplyPriceItems(items, unitPriceOf, context.errorMarginPercent)
      .total,
  });
  const base = totals(lines);

  let selections: OptionRef[][] = [[]];
  for (const { characteristicId, optionIds } of dimensions) {
    selections = selections.flatMap((selection) =>
      optionIds.map((optionId) => [
        ...selection,
        { characteristicId, optionId },
      ]),
    );
  }
  let entries = selections.flatMap((options) => {
    const own = totals(suppliesForSelection(lines, options, context));
    const cost = own.cost - base.cost;
    const price = product.fixedPrice ? 0 : own.price - base.price;
    return cost || price ? [{ options, cost, price }] : [];
  });
  for (const dimension of dimensions) entries = collapse(entries, dimension);
  return entries;
}

/** Si todas las opciones de una característica dan lo mismo, no la nombra. */
function collapse(
  entries: SupplyPricingEntry[],
  { characteristicId, optionIds }: ProductCharacteristic,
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
    return group.length === optionIds.length && rest.length
      ? [{ ...group[0], options: rest }]
      : group;
  });
}
