/** Aviso de insumos según lo elegido en la línea (§31). */
import {
  Characteristic,
  ColorConfig,
  EstampadoSupplyLine,
  OptionRef,
  Supply,
} from '../../core/models';
import { COLOR_CHARACTERISTIC_ID } from './product-variants.util';
import { supplyDisplayName } from './supply-name.util';

export type RecipeSupply =
  | { supply: Supply; missingName?: undefined }
  | { supply?: undefined; missingName: string };

export interface SupplyCatalog {
  supplies: readonly Supply[];
  characteristics: readonly Characteristic[];
  colors: readonly ColorConfig[];
}

/** Mismas reglas que el backend para comparar nombres (la ñ no es una n). */
function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/(?!(?<=[nN])\u0303)\p{Diacritic}/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** «Familia» de un insumo: nombre, categoría, marca y unidad (§31). */
export function supplyFamilyKey(supply: Supply): string {
  return [
    normalizeName(supply.name),
    supply.category,
    normalizeName(supply.brand ?? ''),
    supply.unit,
  ].join('|');
}

function characteristicsKey(
  values: readonly { characteristicId: string; optionId: string }[] | undefined,
): string {
  return (values ?? [])
    .map((item) => `${item.characteristicId}:${item.optionId}`)
    .sort()
    .join('|');
}

/** El insumo de una línea de la receta; «solo XXL» es siempre el elegido. */
export function resolveSupplyLine(
  line: Pick<EstampadoSupplyLine, 'fixed'>,
  recipe: Supply,
  selection: readonly OptionRef[] | undefined,
  catalog: SupplyCatalog,
): RecipeSupply {
  return line.fixed
    ? { supply: recipe }
    : resolveRecipeSupply(recipe, selection, catalog);
}

/** Qué insumo se descuenta (espejo de `resolveRecipeSupply` del backend). */
export function resolveRecipeSupply(
  recipe: Supply,
  selection: readonly OptionRef[] | undefined,
  catalog: SupplyCatalog,
): RecipeSupply {
  if (!selection?.length) return { supply: recipe };

  const colorId =
    selection.find((ref) => ref.characteristicId === COLOR_CHARACTERISTIC_ID)
      ?.optionId ?? recipe.colorId;
  const wanted = (recipe.characteristics ?? []).map((value) => ({
    characteristicId: value.characteristicId,
    optionId:
      selection.find((ref) => ref.characteristicId === value.characteristicId)
        ?.optionId ?? value.optionId,
  }));
  const wantedKey = characteristicsKey(wanted);
  if (
    wantedKey === characteristicsKey(recipe.characteristics) &&
    (colorId ?? '') === (recipe.colorId ?? '')
  ) {
    return { supply: recipe };
  }

  const group = supplyFamilyKey(recipe);
  const found = catalog.supplies
    .filter(
      (supply) =>
        supplyFamilyKey(supply) === group &&
        characteristicsKey(supply.characteristics) === wantedKey &&
        (supply.colorId ?? '') === (colorId ?? ''),
    )
    .sort((a, b) => b.quantity - a.quantity)[0];
  if (found) return { supply: found };

  // Sin características solo cambia de color si ese color existe (la tinta no).
  if (!wanted.length) return { supply: recipe };

  return {
    missingName: fullName(
      { name: recipe.name, characteristics: wanted, colorId },
      catalog,
    ),
  };
}

/** «Remera lisa · M · Negro»: orden de Ajustes y el color al final. */
function fullName(
  supply: Pick<Supply, 'name' | 'characteristics' | 'colorId'>,
  catalog: SupplyCatalog,
): string {
  const labels = catalog.characteristics.flatMap((item) => {
    const optionId = supply.characteristics?.find(
      (ref) => ref.characteristicId === item.id,
    )?.optionId;
    const option = item.options.find((entry) => entry.id === optionId);
    return option ? [option.label] : [];
  });
  return [
    supplyDisplayName({
      name: supply.name,
      characteristicsLabel: labels.join(' · '),
    }),
    catalog.colors.find((color) => color.id === supply.colorId)?.name,
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface SupplyNoticeLine {
  /** Unidades a producir (lo que no cubre el stock terminado). */
  toProduce: number;
  selection: readonly OptionRef[];
  /** Insumos de la receta, por unidad. */
  recipe: readonly EstampadoSupplyLine[];
}

export interface SupplyNotice {
  ok: boolean;
  text: string;
}

const formatAmount = (value: number) =>
  new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(value);

/**
 * Un aviso por línea, sobre el insumo que cambia con lo elegido (el que más
 * falta). Las líneas que usan el mismo insumo se descuentan en orden. `null`
 * si no hay nada que producir o la receta no depende de la elección.
 */
export function supplyNotices(
  lines: readonly (SupplyNoticeLine | null)[],
  catalog: SupplyCatalog,
): (SupplyNotice | null)[] {
  const used = new Map<string, number>();
  return lines.map((line) => {
    if (!line || line.toProduce <= 0) return null;
    let worst: { have: number; need: number; name: string } | null = null;
    for (const entry of line.recipe) {
      const recipe = catalog.supplies.find((s) => s.id === entry.supplyId);
      const need = (Number(entry.quantity) || 0) * line.toProduce;
      if (!recipe || need <= 0) continue;
      const { supply, missingName } = resolveSupplyLine(
        entry,
        recipe,
        line.selection,
        catalog,
      );
      const varies = !!recipe.characteristics?.length || supply !== recipe;
      const taken = supply ? (used.get(supply.id) ?? 0) : 0;
      if (supply) used.set(supply.id, taken + need);
      if (!varies) continue;
      const have = Math.max(0, (supply?.quantity ?? 0) - taken);
      if (!worst || need - have > worst.need - worst.have) {
        const name = supply ? fullName(supply, catalog) : (missingName ?? '');
        worst = { have, need, name };
      }
    }
    if (!worst) return null;
    const { have, need, name } = worst;
    if (have >= need) {
      return {
        ok: true,
        text: `Hay ${formatAmount(have)} de ${name}`,
      };
    }
    return {
      ok: false,
      text:
        have > 0
          ? `Hay ${formatAmount(have)} de ${name}: hay que comprar ${formatAmount(need - have)} más`
          : `Sin ${name}: hay que comprar ${formatAmount(need)}`,
    };
  });
}
