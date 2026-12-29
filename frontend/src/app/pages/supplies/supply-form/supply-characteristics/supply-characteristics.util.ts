import {
  Characteristic,
  SupplyCharacteristic,
} from '../../../../core/models';

/** Característica sumada al insumo; con «Cargar varios» lleva varias opciones. */
export interface CharacteristicSelection {
  characteristicId: string;
  optionIds: string[];
}

export function selectionFromSupply(
  characteristics: readonly SupplyCharacteristic[] | undefined,
): CharacteristicSelection[] {
  return (characteristics ?? []).map((entry) => ({
    characteristicId: entry.characteristicId,
    optionIds: [entry.optionId],
  }));
}

/** En modo uno elige; en «varios» marca y desmarca. */
export function toggleOption(
  selection: readonly CharacteristicSelection[],
  characteristicId: string,
  optionId: string,
  multi: boolean,
): CharacteristicSelection[] {
  return selection.map((entry) => {
    if (entry.characteristicId !== characteristicId) return entry;
    if (!multi) return { ...entry, optionIds: [optionId] };
    const optionIds = entry.optionIds.includes(optionId)
      ? entry.optionIds.filter((id) => id !== optionId)
      : [...entry.optionIds, optionId];
    return { ...entry, optionIds };
  });
}

/** Deja una sola opción en las que no están en «Cargar varios». */
export function keepSingle(
  selection: readonly CharacteristicSelection[],
  multiId: string | null,
): CharacteristicSelection[] {
  return selection.map((entry) =>
    entry.characteristicId === multiId
      ? entry
      : { ...entry, optionIds: entry.optionIds.slice(0, 1) },
  );
}

/** Nombres (en minúscula) de las agregadas sin opción elegida. */
export function missingCharacteristics(
  selection: readonly CharacteristicSelection[],
  catalog: readonly Characteristic[],
): string[] {
  return selection
    .filter((entry) => !entry.optionIds.length)
    .map((entry) => catalog.find((item) => item.id === entry.characteristicId))
    .filter((item): item is Characteristic => !!item)
    .map((item) => item.name.toLowerCase());
}

export function toSupplyCharacteristics(
  selection: readonly CharacteristicSelection[],
): SupplyCharacteristic[] {
  return selection
    .filter((entry) => entry.optionIds.length)
    .map((entry) => ({
      characteristicId: entry.characteristicId,
      optionId: entry.optionIds[0],
    }));
}

/** Opciones marcadas en «Cargar varios», en el orden de Ajustes. */
export function batchOptions(
  selection: readonly CharacteristicSelection[],
  catalog: readonly Characteristic[],
  multiId: string | null,
): { id: string; label: string }[] {
  const chosen = selection.find((entry) => entry.characteristicId === multiId);
  const characteristic = catalog.find((item) => item.id === multiId);
  if (!chosen || !characteristic) return [];
  return characteristic.options.filter((option) =>
    chosen.optionIds.includes(option.id),
  );
}
