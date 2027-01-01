/** Cuántas unidades se pueden hacer con el insumo, por opción (§31). */
import {
  EstampadoSupplyLine,
  INDISTINTO_COLOR_ID,
  OptionRef,
  ProductCharacteristic,
  Supply,
} from '../../core/models';
import {
  COLOR_CHARACTERISTIC_ID,
  saleCharacteristics,
} from './product-variants.util';
import {
  SupplyCatalog,
  resolveSupplyLine,
  supplyFamilyKey,
} from './variant-supply.util';

/** Clave de una celda: la misma que usa la grilla de stock. */
function cellKeyOf(options: readonly OptionRef[]): string {
  return options
    .map((ref) => `${ref.characteristicId}:${ref.optionId}`)
    .sort()
    .join('|');
}

/**
 * `cells`: las combinaciones que separan stock. Devuelve `null` si ninguna
 * línea de la receta cambia con lo que se elige.
 */
export function makeableUnits(
  cells: readonly OptionRef[][],
  product: { characteristics?: ProductCharacteristic[] },
  recipe: readonly EstampadoSupplyLine[] | null | undefined,
  catalog: SupplyCatalog,
): Map<string, number> | null {
  const sale = saleCharacteristics(
    product,
    catalog.characteristics,
    catalog.colors,
  );
  const chosen = new Set(sale.map((item) => item.id));
  const lines = (recipe ?? []).flatMap((line) => {
    const supply = catalog.supplies.find((item) => item.id === line.supplyId);
    const quantity = Number(line.quantity) || 0;
    return supply && quantity > 0 && varies(supply, chosen, catalog)
      ? [{ supply, quantity, fixed: line.fixed }]
      : [];
  });
  if (!lines.length) return null;

  return new Map(
    cells.map((cell) => {
      // Lo que se elige pero no separa stock (tela): todas sus opciones.
      let selections: OptionRef[][] = [[...cell]];
      for (const item of sale) {
        if (cell.some((ref) => ref.characteristicId === item.id)) continue;
        selections = selections.flatMap((selection) =>
          item.options.map((option) => [
            ...selection,
            { characteristicId: item.id, optionId: option.id },
          ]),
        );
      }
      // Lo ya usado se descuenta: un mismo insumo no se cuenta dos veces.
      const used = new Map<string, number>();
      let total = 0;
      for (const selection of selections) {
        total += unitsFor(selection, lines, catalog, used);
      }
      return [cellKeyOf(cell), total];
    }),
  );
}

function varies(
  recipe: Supply,
  chosen: ReadonlySet<string>,
  catalog: SupplyCatalog,
): boolean {
  if (
    recipe.characteristics?.some((value) => chosen.has(value.characteristicId))
  ) {
    return true;
  }
  if (!chosen.has(COLOR_CHARACTERISTIC_ID)) return false;
  const key = supplyFamilyKey(recipe);
  return catalog.supplies.some(
    (item) =>
      supplyFamilyKey(item) === key &&
      !!item.colorId &&
      item.colorId !== INDISTINTO_COLOR_ID &&
      item.colorId !== recipe.colorId,
  );
}

function unitsFor(
  selection: readonly OptionRef[],
  lines: readonly { supply: Supply; quantity: number; fixed?: boolean }[],
  catalog: SupplyCatalog,
  used: Map<string, number>,
): number {
  const needs = new Map<string, { supply: Supply; perUnit: number }>();
  for (const line of lines) {
    const { supply } = resolveSupplyLine(
      line,
      line.supply,
      selection,
      catalog,
    );
    if (!supply) return 0;
    needs.set(supply.id, {
      supply,
      perUnit: (needs.get(supply.id)?.perUnit ?? 0) + line.quantity,
    });
  }
  const units = Math.min(
    ...[...needs.values()].map(({ supply, perUnit }) => {
      const free = Math.max(0, supply.quantity - (used.get(supply.id) ?? 0));
      return Math.floor(free / perUnit + 1e-9);
    }),
  );
  for (const { supply, perUnit } of needs.values()) {
    used.set(supply.id, (used.get(supply.id) ?? 0) + units * perUnit);
  }
  return units;
}
