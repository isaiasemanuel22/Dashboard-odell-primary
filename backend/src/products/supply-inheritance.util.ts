/** Opciones nuevas de un insumo en los productos que siguen a su familia (§31). */
import { ProductType } from '../common/enums';
import {
  INDISTINTO_COLOR_ID,
  Product,
  ProductEstampado,
  Supply,
} from '../common/interfaces';
import { supplyFamilyKey } from '../print-jobs/variant-supply.util';
import {
  COLOR_CHARACTERISTIC_ID,
  VariantContext,
} from './product-variants.util';

/** Característica (o color) → opciones que tiene la familia. */
export type FamilyOptions = Map<string, Set<string>>;

export function familyOptions(
  familyKey: string,
  supplies: readonly Supply[],
): FamilyOptions {
  const result: FamilyOptions = new Map();
  const family = supplies.filter((item) => supplyFamilyKey(item) === familyKey);
  // Sin características (la tinta) no se hereda nada, tampoco el color.
  if (!family.some((item) => item.characteristics?.length)) return result;
  const add = (id: string, optionId: string) => {
    result.set(id, (result.get(id) ?? new Set()).add(optionId));
  };
  for (const supply of family) {
    for (const value of supply.characteristics ?? []) {
      add(value.characteristicId, value.optionId);
    }
    if (supply.colorId && supply.colorId !== INDISTINTO_COLOR_ID) {
      add(COLOR_CHARACTERISTIC_ID, supply.colorId);
    }
  }
  return result;
}

/** Las opciones que aparecen en `after` y no estaban en `before`. */
export function newOptions(
  before: FamilyOptions,
  after: FamilyOptions,
): FamilyOptions {
  const result: FamilyOptions = new Map();
  for (const [id, options] of after) {
    const added = [...options].filter((item) => !before.get(id)?.has(item));
    if (added.length) result.set(id, new Set(added));
  }
  return result;
}

/**
 * Los productos que cambian (copias): suman las opciones nuevas en lo que
 * tienen con `allOptions`. No sacan opciones ni tocan el stock.
 */
export function inheritNewOptions(
  products: readonly Product[],
  supplies: readonly Supply[],
  added: ReadonlyMap<string, FamilyOptions>,
  context: VariantContext,
): Product[] {
  const familyOf = new Map(
    supplies.map((item) => [item.id, supplyFamilyKey(item)]),
  );
  return products.flatMap((product) => {
    if (
      product.type === ProductType.COMBO ||
      product.includesPieces ||
      product.components?.length ||
      !product.characteristics?.some((item) => item.allOptions)
    ) {
      return [];
    }
    const families = new Set(
      // «Solo XXL» no sigue a la familia.
      ((product as ProductEstampado).supplies ?? [])
        .filter((line) => !line.fixed)
        .map((line) => familyOf.get(line.supplyId)),
    );
    let changed = false;
    const characteristics = product.characteristics.map((entry) => {
      if (!entry.allOptions) return entry;
      const id = entry.characteristicId;
      const source =
        id === COLOR_CHARACTERISTIC_ID
          ? context.colors
          : (context.characteristics.find((item) => item.id === id)?.options ??
            []);
      const wanted = new Set(entry.optionIds);
      for (const [key, options] of added) {
        if (!families.has(key)) continue;
        for (const optionId of options.get(id) ?? []) {
          if (source.some((option) => option.id === optionId)) {
            wanted.add(optionId);
          }
        }
      }
      if (wanted.size === entry.optionIds.length) return entry;
      changed = true;
      // En el orden de Ajustes; lo que ya no esté ahí queda al final.
      const ordered = source
        .map((option) => option.id)
        .filter((optionId) => wanted.has(optionId));
      return {
        ...entry,
        optionIds: [
          ...ordered,
          ...entry.optionIds.filter((item) => !ordered.includes(item)),
        ],
      };
    });
    return changed
      ? [{ ...product, characteristics, updatedAt: new Date().toISOString() }]
      : [];
  });
}
