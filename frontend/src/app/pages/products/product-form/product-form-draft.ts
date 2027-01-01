import { EstampadoSupplyLine, Supply } from '../../../core/models';
import { sanitizePersistableProductImages } from '../../../shared/utils/media-url.util';
import type {
  ProductFormGroup,
  ProductFormState,
} from './services/product-form-state-manager.service';

type DraftValues = ReturnType<ProductFormGroup['getRawValue']>;
type DraftKey = keyof DraftValues;
/** Lo cargado en cada campo, como texto, para saber cuáles cambió el usuario. */
export type ProductDraftBase = Record<DraftKey, string>;

export interface ProductDraftPrice {
  fixed: boolean;
  manual: number | null;
  /** Eligió «Usar precio calculado». */
  calculated: boolean;
}

/**
 * Solo lo que cambió el usuario: al recuperar, el resto sale del producto de
 * hoy y no se pisa, por ejemplo, el stock que se vendió mientras tanto.
 */
export interface ProductDraft {
  changes: Partial<DraftValues>;
  /** Ausente si no se tocó el modo de precio. */
  price?: ProductDraftPrice;
  /** `updatedAt` del producto al empezar a editarlo. */
  productUpdatedAt?: string;
  /** Nombres de los insumos usados, por si alguno se elimina. */
  supplyNames: Record<string, string>;
  /** Había fotos sin subir: esas no entran en el borrador. */
  pendingPhotos: boolean;
}

const TRANSIENT_KEYS: readonly string[] = [
  'categoryPicker',
  'componentPicker',
  'componentQty',
];

/** `marginPercent: null` (lo que emiten las listas) es igual a no tenerlo. */
function serialize(value: unknown): string {
  return (
    JSON.stringify(value, (key, item) =>
      key === 'marginPercent' && item == null ? undefined : item,
    ) ?? ''
  );
}

export function productDraftBase(form: ProductFormGroup): ProductDraftBase {
  return Object.fromEntries(
    Object.entries(form.getRawValue()).map(([key, value]) => [
      key,
      serialize(value),
    ]),
  ) as ProductDraftBase;
}

export function productDraftChanges(
  form: ProductFormGroup,
  base: ProductDraftBase,
): Partial<DraftValues> {
  const values = form.getRawValue();
  values.images = sanitizePersistableProductImages(values.images).images;
  return Object.fromEntries(
    Object.entries(values).filter(
      ([key, value]) =>
        !TRANSIENT_KEYS.includes(key) &&
        serialize(value) !== base[key as DraftKey],
    ),
  ) as Partial<DraftValues>;
}

export function applyProductDraft(
  state: ProductFormState,
  draft: ProductDraft,
): ProductFormState {
  return { ...state, ...structuredClone(draft.changes) };
}

export function draftSupplyNames(
  changes: Partial<DraftValues>,
  supplies: readonly Supply[],
): Record<string, string> {
  const used = new Set(
    [...(changes.supplyLines ?? []), ...(changes.packagingLines ?? [])].map(
      (line) => line.supplyId,
    ),
  );
  return Object.fromEntries(
    supplies
      .filter((supply) => used.has(supply.id))
      .map((supply) => [supply.id, supply.name]),
  );
}

/** Vacía los insumos que ya no existen, para que el formulario los pida de nuevo. */
export function dropMissingSupplies(
  draft: ProductDraft,
  supplies: readonly Supply[],
): { draft: ProductDraft; missing: string[] } {
  const existing = new Set(supplies.map((supply) => supply.id));
  const missing = new Set<string>();
  const clean = (lines: EstampadoSupplyLine[]) =>
    lines.map((line) => {
      if (!line.supplyId || existing.has(line.supplyId)) return line;
      missing.add(draft.supplyNames[line.supplyId] ?? 'un insumo');
      const { fixed, ...rest } = line;
      void fixed;
      return { ...rest, supplyId: '' };
    });
  const { supplyLines, packagingLines } = draft.changes;
  return {
    draft: {
      ...draft,
      changes: {
        ...draft.changes,
        ...(supplyLines ? { supplyLines: clean(supplyLines) } : {}),
        ...(packagingLines ? { packagingLines: clean(packagingLines) } : {}),
      },
    },
    missing: [...missing],
  };
}
