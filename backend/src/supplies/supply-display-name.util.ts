import { Characteristic, Supply } from '../common/interfaces';

type SupplyRef = Pick<Supply, 'characteristics'>;

/** Opciones del insumo unidas con « · », en el orden de las características. */
export function supplyCharacteristicsLabel(
  supply: SupplyRef,
  characteristics: Characteristic[] = [],
): string | undefined {
  if (!supply.characteristics?.length) return undefined;
  const labels: string[] = [];
  for (const characteristic of characteristics) {
    const value = supply.characteristics.find(
      (item) => item.characteristicId === characteristic.id,
    );
    const option = characteristic.options.find(
      (item) => item.id === value?.optionId,
    );
    if (option) labels.push(option.label);
  }
  return labels.length ? labels.join(' · ') : undefined;
}

/** Nombre que distingue insumos homónimos («Remera lisa · M»). Solo para texto. */
export function supplyDisplayName(
  supply: SupplyRef & Pick<Supply, 'name'>,
  characteristics: Characteristic[] = [],
): string {
  const label = supplyCharacteristicsLabel(supply, characteristics);
  return label ? `${supply.name} · ${label}` : supply.name;
}
