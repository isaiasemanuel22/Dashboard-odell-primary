import {
  Characteristic,
  CharacteristicPayload,
} from '../../../core/models';
import { normalizeSearchText } from '../../../shared/utils/search-text.util';

export interface DraftOption {
  /** Sin id: opción nueva. */
  id?: string;
  label: string;
  key: string;
}

export interface CharacteristicDraft {
  id?: string;
  name: string;
  forSupplies: boolean;
  forProducts: boolean;
  chosenOnSale: boolean;
  options: DraftOption[];
  /** Texto del campo «Agregar opción», todavía sin sumar. */
  pending: string;
}

let draftKey = 0;

export function newDraft(item?: Characteristic): CharacteristicDraft {
  return {
    id: item?.id,
    name: item?.name ?? '',
    forSupplies: item?.forSupplies ?? true,
    forProducts: item?.forProducts ?? true,
    chosenOnSale: item?.chosenOnSale ?? true,
    options: (item?.options ?? []).map((option) => ({
      ...option,
      key: option.id,
    })),
    pending: '',
  };
}

/** Suma lo escrito en «Agregar opción», si no está repetido. */
export function pushPendingOption(draft: CharacteristicDraft): void {
  const label = draft.pending.trim();
  if (!label) return;
  const key = normalizeSearchText(label);
  if (
    !draft.options.some((item) => normalizeSearchText(item.label) === key)
  ) {
    draft.options = [...draft.options, { label, key: `new-${++draftKey}` }];
  }
  draft.pending = '';
}

export function moveOption(
  draft: CharacteristicDraft,
  index: number,
  step: -1 | 1,
): void {
  const target = index + step;
  if (target < 0 || target >= draft.options.length) return;
  const options = [...draft.options];
  [options[index], options[target]] = [options[target], options[index]];
  draft.options = options;
}

export function draftError(draft: CharacteristicDraft): string {
  if (!draft.name.trim()) return 'Escribí el nombre de la característica.';
  if (!draft.options.length && !draft.pending.trim()) {
    return 'Agregá al menos una opción.';
  }
  if (draft.options.some((option) => !option.label.trim())) {
    return 'Completá o quitá las opciones vacías.';
  }
  return '';
}

export function draftPayload(draft: CharacteristicDraft): CharacteristicPayload {
  return {
    name: draft.name.trim(),
    forSupplies: draft.forSupplies,
    forProducts: draft.forProducts,
    chosenOnSale: draft.chosenOnSale,
    options: draft.options.map(({ id, label }) =>
      id ? { id, label: label.trim() } : { label: label.trim() },
    ),
  };
}
