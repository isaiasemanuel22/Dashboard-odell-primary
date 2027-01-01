/** El producto hereda las características del insumo que usa (§31). */
import {
  EstampadoSupplyLine,
  INDISTINTO_COLOR_ID,
  ProductCharacteristic,
} from '../../../../../core/models';
import { COLOR_CHARACTERISTIC_ID } from '../../../../../shared/utils/product-variants.util';
import {
  SupplyCatalog,
  supplyFamilyKey,
} from '../../../../../shared/utils/variant-supply.util';
import {
  parseSupplyChoice,
  supplyChoice,
} from '../../../../../shared/utils/supply-choice.util';
import { separatesByDefault } from './product-form-characteristics.util';

export interface InheritedCharacteristic {
  /** Unión de lo que tienen los insumos de la familia, en el orden de Ajustes. */
  optionIds: string[];
  supplyName: string;
}

/** Cada insumo de la receta, con «solo» si es uno fijo (`supplyChoice`). */
export function recipeSupplyIds(
  lines: readonly EstampadoSupplyLine[] | null | undefined,
): string[] {
  return [...new Set((lines ?? []).map(supplyChoice).filter(Boolean))];
}

/** Lo que da la receta, en el orden de Ajustes y con «Color» al final. */
export function inheritedCharacteristics(
  supplyIds: readonly string[],
  catalog: SupplyCatalog,
  allowColor: boolean,
): Map<string, InheritedCharacteristic> {
  const found = new Map<string, { ids: Set<string>; supplyName: string }>();
  const add = (id: string, optionId: string, supplyName: string) => {
    const entry = found.get(id) ?? { ids: new Set<string>(), supplyName };
    entry.ids.add(optionId);
    found.set(id, entry);
  };

  for (const choice of supplyIds) {
    const { supplyId, fixed } = parseSupplyChoice(choice);
    const recipe = catalog.supplies.find((item) => item.id === supplyId);
    if (!recipe) continue;
    const key = supplyFamilyKey(recipe);
    // «Solo XXL» da nada más que lo suyo.
    const family = fixed
      ? [recipe]
      : catalog.supplies.filter((item) => supplyFamilyKey(item) === key);
    // Sin características (la tinta) no se hereda nada, tampoco el color.
    if (!family.some((item) => item.characteristics?.length)) continue;
    for (const supply of family) {
      for (const value of supply.characteristics ?? []) {
        add(value.characteristicId, value.optionId, recipe.name);
      }
      if (
        allowColor &&
        supply.colorId &&
        supply.colorId !== INDISTINTO_COLOR_ID
      ) {
        add(COLOR_CHARACTERISTIC_ID, supply.colorId, recipe.name);
      }
    }
  }

  const result = new Map<string, InheritedCharacteristic>();
  const put = (id: string, options: readonly { id: string }[]) => {
    const entry = found.get(id);
    const optionIds = options
      .map((option) => option.id)
      .filter((optionId) => entry?.ids.has(optionId));
    if (entry && optionIds.length) {
      result.set(id, { optionIds, supplyName: entry.supplyName });
    }
  };
  for (const item of catalog.characteristics) {
    if (item.forProducts) put(item.id, item.options);
  }
  put(COLOR_CHARACTERISTIC_ID, catalog.colors);
  return result;
}

/** Las que la receta da y el producto no tiene (o tiene sin marcar nada). */
export function missingInheritance(
  current: readonly ProductCharacteristic[],
  inherited: ReadonlyMap<string, InheritedCharacteristic>,
): string[] {
  return [...inherited.keys()].filter(
    (id) =>
      !current.some(
        (entry) => entry.characteristicId === id && entry.optionIds.length,
      ),
  );
}

/** Suma con todas las opciones; lo que ya tenía marcado se respeta. */
export function applyInheritance(
  current: readonly ProductCharacteristic[],
  ids: readonly string[],
  inherited: ReadonlyMap<string, InheritedCharacteristic>,
  catalog: SupplyCatalog['characteristics'],
): ProductCharacteristic[] {
  let result = [...current];
  for (const [id, info] of inherited) {
    if (!ids.includes(id)) continue;
    const existing = result.find((entry) => entry.characteristicId === id);
    if (existing?.optionIds.length) continue;
    const entry: ProductCharacteristic = {
      characteristicId: id,
      optionIds: [...info.optionIds],
      separatesStock:
        existing?.separatesStock ?? separatesByDefault(id, result, catalog),
      allOptions: true,
    };
    result = existing
      ? result.map((item) => (item === existing ? entry : item))
      : [...result, entry];
  }
  return result;
}

/**
 * Al pasar un insumo de «todos» a «solo» (o al revés) las opciones lo siguen:
 * con «solo» queda lo que da la receta; al volver, si estaba todo, todo.
 */
export function followFixedSupplies(
  current: readonly ProductCharacteristic[],
  added: readonly string[],
  removed: readonly string[],
  before: ReadonlyMap<string, InheritedCharacteristic>,
  after: ReadonlyMap<string, InheritedCharacteristic>,
): ProductCharacteristic[] {
  const narrows = added.some((choice) => parseSupplyChoice(choice).fixed);
  const widens = removed.some((choice) => parseSupplyChoice(choice).fixed);
  if (!narrows && !widens) return [...current];
  return current.map((entry) => {
    const options = after.get(entry.characteristicId)?.optionIds;
    const had = before.get(entry.characteristicId)?.optionIds;
    if (!options || !entry.optionIds.length) return entry;
    const hadAll = had?.every((id) => entry.optionIds.includes(id)) ?? false;
    const kept = entry.optionIds.filter((id) => options.includes(id));
    const optionIds =
      (widens && hadAll) || !kept.length ? options : narrows ? kept : null;
    return optionIds
      ? withAllOptionsFlag({ ...entry, optionIds: [...optionIds] }, after)
      : entry;
  });
}

/** `allOptions`: marcadas todas las de la familia. */
export function withAllOptionsFlag(
  entry: ProductCharacteristic,
  inherited: ReadonlyMap<string, InheritedCharacteristic>,
): ProductCharacteristic {
  const family = inherited.get(entry.characteristicId);
  if (family) {
    return {
      ...entry,
      allOptions: family.optionIds.every((id) => entry.optionIds.includes(id)),
    };
  }
  return entry.allOptions ? { ...entry, allOptions: false } : entry;
}
