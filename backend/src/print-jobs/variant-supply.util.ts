/** Qué insumo se descuenta según lo elegido en la línea (§31). */
import {
  Characteristic,
  ColorConfig,
  EstampadoSupplyLine,
  Supply,
} from '../common/interfaces';
import { normalizeName } from '../common/utils/normalize-name.util';
import { COLOR_CHARACTERISTIC_ID } from '../products/product-variants.util';
import { supplyDisplayName } from '../supplies/supply-display-name.util';

export type RecipeSupply =
  | { supply: Supply; missingName?: undefined }
  | { supply?: undefined; missingName: string };

/** «Familia»: mismo grupo del listado (nombre, categoría, marca y unidad). */
export function supplyFamilyKey(supply: Supply): string {
  return [
    normalizeName(supply.name),
    supply.category,
    supply.brandId ?? normalizeName(supply.brand ?? ''),
    supply.unit,
  ].join('|');
}

function characteristicsKey(supply: Pick<Supply, 'characteristics'>): string {
  return (supply.characteristics ?? [])
    .map((item) => `${item.characteristicId}:${item.optionId}`)
    .sort()
    .join('|');
}

/** El insumo de una línea de la receta; «solo XXL» es siempre el elegido. */
export function resolveSupplyLine(
  line: Pick<EstampadoSupplyLine, 'fixed'>,
  recipe: Supply,
  selection: Parameters<typeof resolveRecipeSupply>[1],
  catalog: Parameters<typeof resolveRecipeSupply>[2],
): RecipeSupply {
  return line.fixed
    ? { supply: recipe }
    : resolveRecipeSupply(recipe, selection, catalog);
}

export function resolveRecipeSupply(
  recipe: Supply,
  selection: { characteristicId: string; optionId: string }[] | undefined,
  catalog: {
    supplies: Supply[];
    characteristics: Characteristic[];
    colors: ColorConfig[];
  },
): RecipeSupply {
  if (!selection?.length) return { supply: recipe };

  const chosenColor = selection.find(
    (ref) => ref.characteristicId === COLOR_CHARACTERISTIC_ID,
  )?.optionId;
  const colorId = chosenColor ?? recipe.colorId;
  const wanted = (recipe.characteristics ?? []).map((value) => ({
    characteristicId: value.characteristicId,
    optionId:
      selection.find((ref) => ref.characteristicId === value.characteristicId)
        ?.optionId ?? value.optionId,
  }));
  const wantedKey = characteristicsKey({ characteristics: wanted });
  if (
    wantedKey === characteristicsKey(recipe) &&
    (colorId ?? '') === (recipe.colorId ?? '')
  ) {
    return { supply: recipe };
  }

  const group = supplyFamilyKey(recipe);
  const found = catalog.supplies
    .filter(
      (supply) =>
        supplyFamilyKey(supply) === group &&
        characteristicsKey(supply) === wantedKey &&
        (supply.colorId ?? '') === (colorId ?? ''),
    )
    .sort((a, b) => b.quantity - a.quantity)[0];
  if (found) return { supply: found };

  // Sin características solo cambia de color si ese color existe (la tinta no).
  if (!wanted.length) return { supply: recipe };

  return {
    missingName: [
      supplyDisplayName(
        { name: recipe.name, characteristics: wanted },
        catalog.characteristics,
      ),
      catalog.colors.find((color) => color.id === colorId)?.name,
    ]
      .filter(Boolean)
      .join(' · '),
  };
}
