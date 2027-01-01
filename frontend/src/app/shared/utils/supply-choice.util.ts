/** «Todos los talles» o «solo XXL» al elegir un insumo de la receta (§31). */
import { Characteristic, EstampadoSupplyLine, Supply } from '../../core/models';
import { supplyDisplayName } from './supply-name.util';
import { supplyFamilyKey } from './variant-supply.util';

/** Dónde se puede elegir la familia: la receta de un producto con características. */
export interface SupplyFamilies {
  characteristics: readonly Characteristic[];
  /** En 3D el color no cambia el insumo que se descuenta. */
  color: boolean;
}

const FIXED_SUFFIX = '|solo';

/** El insumo y si es «solo» ese, en un único valor del selector. */
export function supplyChoice(
  line: Pick<EstampadoSupplyLine, 'supplyId' | 'fixed'>,
): string {
  return line.supplyId && line.fixed
    ? `${line.supplyId}${FIXED_SUFFIX}`
    : line.supplyId;
}

export function parseSupplyChoice(choice: string): {
  supplyId: string;
  fixed: boolean;
} {
  const fixed = choice.endsWith(FIXED_SUFFIX);
  return {
    supplyId: fixed ? choice.slice(0, -FIXED_SUFFIX.length) : choice,
    fixed,
  };
}

/** Las características del insumo que se eligen al vender el producto. */
export function generalCharacteristics(
  supply: Pick<Supply, 'characteristics'>,
  catalog: readonly Characteristic[],
): Characteristic[] {
  return catalog.filter(
    (item) =>
      item.forProducts &&
      item.chosenOnSale &&
      supply.characteristics?.some(
        (value) => value.characteristicId === item.id,
      ),
  );
}

/** Los insumos que entran en la misma opción «todos los talles». */
export function supplyGroupKey(supply: Supply, families: SupplyFamilies): string {
  const general = generalCharacteristics(supply, families.characteristics);
  const own = (supply.characteristics ?? [])
    .filter(
      (value) => !general.some((item) => item.id === value.characteristicId),
    )
    .map((value) => `${value.characteristicId}:${value.optionId}`)
    .sort();
  return [
    supplyFamilyKey(supply),
    general.map((item) => item.id).join(','),
    ...own,
    families.color ? '' : (supply.colorId ?? ''),
  ].join('|');
}

/** «Remera spum · todos los talles»; null si no tiene nada que se elija. */
export function supplyFamilyLabel(
  supply: Supply,
  families: Pick<SupplyFamilies, 'characteristics'>,
): string | null {
  const general = generalCharacteristics(supply, families.characteristics);
  if (!general.length) return null;
  const own = families.characteristics.flatMap((item) => {
    if (general.includes(item)) return [];
    const optionId = supply.characteristics?.find(
      (value) => value.characteristicId === item.id,
    )?.optionId;
    return item.options.find((option) => option.id === optionId)?.label ?? [];
  });
  return supplyDisplayName({
    name: supply.name,
    characteristicsLabel: [...own, allOf(general)].join(' · '),
  });
}

/** Cómo se nombra el insumo de una línea: «todos los talles» si no es «solo» uno. */
export function supplyLineName(
  line: Pick<EstampadoSupplyLine, 'fixed'>,
  supply: Supply,
  characteristics: readonly Characteristic[] | undefined,
): string {
  const family =
    characteristics && !line.fixed
      ? supplyFamilyLabel(supply, { characteristics })
      : null;
  return family ?? supplyDisplayName(supply);
}

/** «todos los talles», «todas las telas», «todos los talles y telas». */
function allOf(items: readonly Characteristic[]): string {
  const names = items.map((item) => item.name.trim().toLowerCase());
  const article = names[0].endsWith('a') ? 'todas las' : 'todos los';
  const plurals = names.map(plural);
  const last = plurals.pop();
  return `${article} ${plurals.length ? `${plurals.join(', ')} y ${last}` : last}`;
}

function plural(name: string): string {
  if (/s$/.test(name)) return name;
  if (/z$/.test(name)) return name.replace(/z$/, 'ces');
  return /[aeiouáéó]$/.test(name) ? `${name}s` : `${name}es`;
}
