import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  FdmFilamentLine,
  FilamentType,
  Product,
  ProductType,
} from '../../../../core/models';
import { ProductsService } from '../../../../core/services/products.service';
import { extractApiErrorMessage } from '../../../../shared/utils/api-error';
import {
  normalizeColorChanges,
  normalizePurgeGrams,
  totalFdmFilamentGrams,
} from '../../../../shared/utils/fdm.helpers';
import { CatalogFacade } from '../../../../store/catalog/catalog.facade';
import {
  ProductPayloadBuilderService,
  ProductPayloadInput,
} from './product-payload-builder.service';

/** Una placa del .3mf lista para convertirse en una pieza FDM. */
export interface Plate3mfPieceInput {
  plate: number;
  filaments: FdmFilamentLine[];
  printTimeHours: number | null;
  purgeGrams: number | null;
  colorChanges: number | null;
}

export interface Plate3mfCreated {
  plate: number;
  product: Product;
}

export interface Plate3mfFailed {
  plate: number;
  name: string;
  message: string;
}

export interface Plate3mfGenerateResult {
  created: Plate3mfCreated[];
  failed: Plate3mfFailed[];
}

/** «<base> · placa N» */
export function plate3mfPieceName(baseName: string, plate: number): string {
  return `${baseName.trim()} · placa ${plate}`;
}

/** Nombre base: el del producto si lo hay; si no, el del archivo sin «.3mf». */
export function plate3mfBaseName(
  productName: string,
  fileName: string,
): string {
  const name = productName.trim();
  if (name) return name;
  return fileName.replace(/\.3mf$/i, '').trim() || 'Pieza';
}

/**
 * Crea un producto FDM por placa, sin publicar. Precio y costo los calcula el
 * backend al crear (se manda 0, igual que cuando el formulario no tiene precio
 * fijo): no se duplica la lógica de costos acá.
 */
@Injectable({ providedIn: 'root' })
export class Product3mfPlatesService {
  private readonly productsService = inject(ProductsService);
  private readonly payloadBuilder = inject(ProductPayloadBuilderService);
  private readonly catalog = inject(CatalogFacade);

  async generate(
    plates: Plate3mfPieceInput[],
    baseName: string,
    categoryIds: string[],
    onProgress?: (done: number, total: number) => void,
  ): Promise<Plate3mfGenerateResult> {
    const created: Plate3mfCreated[] = [];
    const failed: Plate3mfFailed[] = [];
    onProgress?.(0, plates.length);
    for (let i = 0; i < plates.length; i++) {
      const input = plates[i]!;
      const name = plate3mfPieceName(baseName, input.plate);
      try {
        const product = await firstValueFrom(
          this.productsService.createProduct(
            this.buildPayload(input, name, categoryIds),
          ),
        );
        created.push({ plate: input.plate, product });
      } catch (err: unknown) {
        failed.push({
          plate: input.plate,
          name,
          message: extractApiErrorMessage(
            err as { error?: { message?: string | string[] } },
            'No se pudo crear la pieza',
          ),
        });
      }
      onProgress?.(i + 1, plates.length);
    }
    if (created.length) this.catalog.productCreated();
    return { created, failed };
  }

  private buildPayload(
    input: Plate3mfPieceInput,
    name: string,
    categoryIds: string[],
  ) {
    const lines = input.filaments;
    const payloadInput: ProductPayloadInput = {
      type: ProductType.FDM,
      name,
      description: '',
      isCombo: false,
      is3D: true,
      isFdm: true,
      isResina: false,
      isEstampado: false,
      usesPieceAssembly: false,
      finalPrice: 0,
      effectiveCost: 0,
      suggestedPrice: null,
      categoryIds,
      images: [],
      attachments: [],
      published: false,
      finishedStock: 0,
      components: [],
      assemblyTimeHours: 0,
      grams: totalFdmFilamentGrams(lines),
      totalFilamentGrams: totalFdmFilamentGrams(lines),
      printTimeHours: Number(input.printTimeHours) || 0,
      workTimeHours: 0,
      filaments: lines,
      filamentType: lines[0]?.filamentType ?? FilamentType.PLA,
      filamentLines: lines,
      purgeGrams: normalizePurgeGrams(input.purgeGrams),
      colorChanges: normalizeColorChanges(input.colorChanges),
      preferredPrinterId: null,
      resinType: '',
      colorId: '',
      washMinutes: 0,
      cureMinutes: 0,
      prints: [],
      pressCycles: [],
      supplyLines: [],
      packagingLines: [],
      sizeWidthCm: 0,
      sizeLengthCm: 0,
      sizeHeightCm: 0,
      impresos: [],
    };
    return this.payloadBuilder.buildCreatePayload(payloadInput);
  }
}
