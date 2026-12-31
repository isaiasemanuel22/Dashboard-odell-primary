import {
  ColorConfig,
  FdmFilamentLine,
  FilamentType,
  Product,
  ProductType,
} from '../../../core/models';
import {
  Bambu3mfFilament,
  mapBambuFilamentType,
} from '../../../shared/utils/bambu-3mf.parser';
import { nearestCatalogColorId } from '../../../shared/utils/color.helpers';
import {
  createEmptyFdmFilamentLine,
  createFdmFilamentLineId,
  totalFdmFilamentGrams,
} from '../../../shared/utils/fdm.helpers';
import { ProductFormPreset } from './product-form.view-model';
import { ProductFormGroup } from './services/product-form-state-manager.service';

export interface Apply3mfToProductFormInput {
  filaments: FdmFilamentLine[];
  printTimeHours: number | null;
  purgeGrams: number | null;
  colorChanges: number | null;
}

/**
 * Un archivo sin gramos (sin laminar) no pisa los que ya están cargados: se
 * conservan filamentos, purga y cambios de color.
 */
export function keepsLoadedGrams(
  fileLines: FdmFilamentLine[],
  loadedLines: FdmFilamentLine[],
): boolean {
  return (
    totalFdmFilamentGrams(fileLines) <= 0 &&
    totalFdmFilamentGrams(loadedLines) > 0
  );
}

/**
 * Escribe el resultado del parser .3mf en el mismo FormGroup que edita el
 * usuario (única fuente de verdad para pricing y controles de producción).
 */
export function apply3mfResultToProductForm(
  form: ProductFormGroup,
  input: Apply3mfToProductFormInput,
): void {
  if (keepsLoadedGrams(input.filaments, form.controls.filamentLines.value)) {
    if (input.printTimeHours != null) {
      form.patchValue({ printTimeHours: Number(input.printTimeHours) || 0 });
    }
    return;
  }
  const filaments = input.filaments.length
    ? input.filaments
    : form.controls.filamentLines.value;
  const printTimeHours =
    input.printTimeHours != null
      ? input.printTimeHours
      : form.controls.printTimeHours.value;
  const firstType =
    filaments.find((row) => row.filamentType)?.filamentType ??
    form.controls.filamentType.value;

  form.patchValue({
    filamentLines: filaments,
    filamentType: firstType,
    grams: totalFdmFilamentGrams(filaments),
    printTimeHours: Number(printTimeHours) || 0,
    purgeGrams: input.purgeGrams,
    colorChanges: input.colorChanges,
  });
}

/** Filamentos de una placa del .3mf como filas del formulario (color más cercano del catálogo). */
export function bambuFilamentsToFdmLines(
  filaments: Bambu3mfFilament[],
  catalog: ColorConfig[],
): FdmFilamentLine[] {
  if (!filaments.length) {
    return [createEmptyFdmFilamentLine(FilamentType.PLA)];
  }
  return filaments.map((f) => ({
    id: createFdmFilamentLineId(),
    filamentType: mapBambuFilamentType(f.type) as FilamentType,
    grams: Math.max(0, Number(f.grams) || 0),
    colorId: nearestCatalogColorId(f.color, catalog),
    source: '3mf' as const,
  }));
}

/** Combo precargado con una unidad de cada pieza creada (el usuario revisa y guarda). */
export function buildComboPresetFromPieces(
  pieces: Product[],
  name: string,
  categoryIds: string[],
): ProductFormPreset {
  return {
    type: ProductType.COMBO,
    name,
    categoryIds,
    components: pieces.map((piece) => ({ productId: piece.id, quantity: 1 })),
  };
}
