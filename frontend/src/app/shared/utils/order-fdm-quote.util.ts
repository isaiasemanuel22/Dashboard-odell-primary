import {
  CostBreakdown,
  EstampadoSupplyLine,
  FilamentType,
  GeneralSettings,
  OrderLineDraft,
  Product,
  ProductType,
  ResinType,
  ServiceType,
  Supply,
  isProduct3D,
} from '../../core/models';
import { ProductCostCalculationService } from '../../core/services/product-cost-calculation.service';
import { normalizeFdmFilaments, totalFdmFilamentGrams } from './fdm.helpers';
import {
  getMarginForService,
  priceFromCostAndMargin,
} from './pricing.util';
import {
  productUsesPieceAssembly,
  resolveProductGrams,
  resolveProductPrintTimeHours,
} from './product.helpers';
import {
  packagingPriceFromValue,
  supplyCostFromValue,
  supplyPriceFromValue,
} from './supply-line-value.util';

export function isFdmQuoteConfigured(
  line: Pick<
    OrderLineDraft,
    'grams' | 'printTimeHours' | 'filamentType' | 'filaments'
  >,
): boolean {
  const printTimeHours = Number(line.printTimeHours) || 0;
  if (line.filaments?.length) {
    const grams = totalFdmFilamentGrams(line.filaments);
    const hasType = line.filaments.some((row) => !!row.filamentType);
    return hasType && (grams > 0 || printTimeHours > 0);
  }
  if (!line.filamentType) return false;
  const grams = Number(line.grams) || 0;
  return grams > 0 || printTimeHours > 0;
}

/** Resina manual (o con tipo en la línea) lista para costear. */
export function isResinQuoteConfigured(
  line: Pick<
    OrderLineDraft,
    'grams' | 'printTimeHours' | 'resinType' | 'printProcess'
  >,
): boolean {
  if (line.printProcess === 'fdm') return false;
  if (line.printProcess !== 'resina' && !line.resinType) return false;
  if (!line.resinType) return false;
  const grams = Number(line.grams) || 0;
  const printTimeHours = Number(line.printTimeHours) || 0;
  return grams > 0 || printTimeHours > 0;
}

export function isImpresion3DLine(serviceType: ServiceType): boolean {
  return serviceType === ServiceType.IMPRESION_3D;
}

/** Insumo de catálogo en la línea: cantidad × precio, aunque el proceso aún esté en 0. */
export function lineHasCatalogSupplies(
  line: {
    estampadoSupplies?: { supplyId?: string; quantity?: number }[] | null;
    packagingSupplies?: { supplyId?: string; quantity?: number }[] | null;
  },
): boolean {
  return [
    ...(line.estampadoSupplies ?? []),
    ...(line.packagingSupplies ?? []),
  ].some((entry) => !!entry.supplyId?.trim() && Number(entry.quantity) > 0);
}

/** Catálogo RESINA o presupuesto manual en modo resina. */
export function isResinQuoteLine(
  line: OrderLineDraft,
  product: Product | undefined,
): boolean {
  if (product?.type === ProductType.RESINA) return true;
  if (product?.type === ProductType.FDM) return false;
  if (line.productId?.trim()) return false;
  // printProcess gana sobre un resinType residual del form/producto.
  if (line.printProcess === 'fdm') return false;
  return line.printProcess === 'resina' || !!line.resinType;
}

export function shouldShowFdmQuoteFields(
  line: OrderLineDraft,
  product: Product | undefined,
): boolean {
  if (!isImpresion3DLine(line.serviceType)) return false;
  if (!line.productId?.trim()) return true;
  if (!product) return true;
  return (
    product.type === ProductType.FDM ||
    product.type === ProductType.COMBO ||
    product.type === ProductType.RESINA
  );
}

/**
 * N6: mano de obra al cotizar un producto de catálogo.
 * Con piezas: solo el armado (la MO de cada parte ya está en su costo/precio).
 * Sin piezas: trabajo + armado.
 */
export function resolveQuoteLaborHoursFromProduct(
  product: Product,
  _catalog: Product[] = [],
): number {
  if (productUsesPieceAssembly(product)) {
    return Math.max(0, Number(product.assemblyTimeHours) || 0);
  }
  const work =
    'workTimeHours' in product ? Number(product.workTimeHours) || 0 : 0;
  const assembly = Number(product.assemblyTimeHours) || 0;
  return Math.max(0, work) + Math.max(0, assembly);
}

/**
 * El producto no tiene material cargado y en la línea tampoco hay gramos: el
 * tipo de filamento es solo el valor inicial del selector y no se muestra.
 */
export function hasNoMaterial(
  line: OrderLineDraft,
  product: Product | undefined,
): boolean {
  if (!product) return false;
  const own = product as { filamentType?: unknown; filaments?: unknown[] };
  if (own.filamentType || own.filaments?.length) return false;
  const grams = line.filaments?.length
    ? line.filaments.reduce((sum, row) => sum + (Number(row.grams) || 0), 0)
    : Number(line.grams) || 0;
  return !(grams > 0);
}

/** Completa campos vacíos / specs de la línea con los del producto de catálogo. */
export function applyProductSpecsToFdmLine(
  line: OrderLineDraft,
  product: Product | undefined,
  catalog: Product[] = [],
): void {
  if (!product || !isImpresion3DLine(line.serviceType)) return;

  if (product.type === ProductType.FDM || product.type === ProductType.RESINA) {
    if (!isProduct3D(product)) return;
    if (!line.conceptManual) {
      line.customName = product.name;
    }
    if (productUsesPieceAssembly(product)) {
      line.printTimeHours = resolveProductPrintTimeHours(product, catalog);
      line.grams = resolveProductGrams(product, catalog);
    } else {
      if (product.printTimeHours != null) {
        line.printTimeHours = product.printTimeHours;
      }
      if (product.grams != null) line.grams = product.grams;
    }
    line.workTimeHours = resolveQuoteLaborHoursFromProduct(product, catalog);
    line.estampadoSupplies = structuredClone(product.supplies ?? []);
    line.packagingSupplies = structuredClone(product.packagingSupplies ?? []);

    if (product.type === ProductType.RESINA) {
      // Resina no usa filamentos; alcanza grams + tiempos del producto.
      line.filaments = undefined;
      line.resinType = product.resinType;
      line.washMinutes = Number(product.washMinutes) || 0;
      line.cureMinutes = Number(product.cureMinutes) || 0;
      return;
    }

    if (product.filaments?.length) {
      // N1: en presupuesto no se cotiza por marca; solo tipo + promedio.
      line.filaments = normalizeFdmFilaments(
        product.filaments.map((row) => ({
          ...row,
          brand: undefined,
        })),
        {
          grams: product.grams,
          filamentType: product.filamentType,
        },
      );
      line.grams = totalFdmFilamentGrams(line.filaments);
      line.filamentType =
        line.filaments.find((row) => row.filamentType)?.filamentType ??
        product.filamentType;
    } else {
      if (product.filamentType) line.filamentType = product.filamentType;
      line.filaments = normalizeFdmFilaments(undefined, {
        grams: line.grams ?? product.grams,
        filamentType: product.filamentType,
        colorId: product.colorId,
      });
      if (!line.filaments.length) {
        line.filaments = undefined;
      }
    }
  } else if (product.type === ProductType.COMBO) {
    if (!line.conceptManual) {
      line.customName = product.name;
    }
    line.grams = resolveProductGrams(product, catalog);
    line.printTimeHours = resolveProductPrintTimeHours(product, catalog);
    line.workTimeHours = resolveQuoteLaborHoursFromProduct(product, catalog);
    line.packagingSupplies = structuredClone(product.packagingSupplies ?? []);
  }
}

export interface FdmQuoteSpecs {
  productType: ProductType.FDM | ProductType.RESINA;
  /** Solo resina. */
  brand?: string;
  resinType?: ResinType | string;
  washMinutes?: number;
  cureMinutes?: number;
  /** Solo FDM: gramos por unidad; entran a la base del margen de error. */
  purgeGrams?: number;
  /** Solo FDM: su luz y máquina reemplazan a las del perfil por defecto. */
  preferredPrinterId?: string | null;
}

/**
 * Costo del proceso 3D de una línea (filamento o resina); `null` si todavía
 * faltan datos para costear. Lo usan el precio y todos los desgloses.
 */
export function fdmProcessBreakdown(
  line: OrderLineDraft,
  specs: FdmQuoteSpecs,
  costCalculator: ProductCostCalculationService,
  settings: GeneralSettings,
  supplies?: Supply[],
): CostBreakdown | null {
  const isResin = specs.productType === ProductType.RESINA;
  const grams = Number(line.grams) || 0;
  const printTimeHours = Number(line.printTimeHours) || 0;
  const ready = isResin
    ? !!specs.resinType && (grams > 0 || printTimeHours > 0)
    : isFdmQuoteConfigured(line);
  if (!ready) return null;

  const process = {
    type: specs.productType,
    grams,
    printTimeHours,
    workTimeHours: Number(line.workTimeHours) || 0,
  };
  // N1: FDM cotiza por promedio del tipo; no pasar marca de producto/filamento.
  const filaments = (line.filaments ?? []).map((row) => ({
    ...row,
    brand: undefined,
  }));
  return costCalculator.calculateCost(
    isResin
      ? {
          ...process,
          brand: specs.brand,
          resinType: specs.resinType,
          washMinutes: specs.washMinutes,
          cureMinutes: specs.cureMinutes,
        }
      : {
          ...process,
          purgeGrams: specs.purgeGrams,
          filamentType: line.filamentType as FilamentType,
          filaments: filaments.length ? filaments : undefined,
          preferredPrinterId: specs.preferredPrinterId,
        },
    { settings, supplies },
  );
}

export function syncFdmQuotePricing(
  line: OrderLineDraft,
  settings: GeneralSettings,
  costCalculator: ProductCostCalculationService,
  marginPercent: number,
  options?: {
    preservePrice?: boolean;
    /** No pisar unitCost snapshot (reabrir presupuesto/pedido). */
    preserveCost?: boolean;
    productType?: ProductType;
    brand?: string;
    resinType?: ResinType | string;
    washMinutes?: number;
    cureMinutes?: number;
    purgeGrams?: number;
    preferredPrinterId?: string | null;
    supplies?: Supply[];
  },
): void {
  if (!isImpresion3DLine(line.serviceType)) return;

  const isResin =
    options?.productType === ProductType.RESINA ||
    (!options?.productType &&
      (line.printProcess === 'resina' || !!options?.resinType || !!line.resinType));
  const processBreakdown = fdmProcessBreakdown(
    line,
    {
      productType: isResin ? ProductType.RESINA : ProductType.FDM,
      brand: options?.brand,
      resinType: options?.resinType ?? line.resinType,
      washMinutes: options?.washMinutes,
      cureMinutes: options?.cureMinutes,
      purgeGrams: options?.purgeGrams ?? line.purgeGrams ?? undefined,
      preferredPrinterId: options?.preferredPrinterId,
    },
    costCalculator,
    settings,
    options?.supplies,
  );
  if (!processBreakdown && !lineHasCatalogSupplies(line)) {
    return;
  }
  const processCost = processBreakdown?.totalCost ?? 0;
  const laborCost = processBreakdown?.laborCost ?? 0;
  // El error del proceso va al precio sin el margen del área (§16.1.1).
  const processErrorCost = processBreakdown?.errorMarginCost ?? 0;

  if (line.productId?.trim()) {
    return;
  }

  const supplyValue = costCalculator.supplyLinesValue(
    line.estampadoSupplies,
    options?.supplies,
  );
  // Packaging: costo = valor; precio = valor × 1,25, sin margen de error (§27.2).
  const packagingValue = costCalculator.supplyLinesValue(
    line.packagingSupplies,
    options?.supplies,
  );
  const errorMarginPercent = Number(settings.errorMarginPercent) || 0;
  const keepCost =
    options?.preserveCost &&
    line.unitCost != null &&
    Number.isFinite(Number(line.unitCost));
  if (!keepCost) {
    line.unitCost =
      processCost +
      supplyCostFromValue(supplyValue, errorMarginPercent) +
      packagingValue;
  }
  const preserve = options?.preservePrice || !!line.unitPriceManual;
  if (!preserve) {
    line.unitPrice =
      priceFromCostAndMargin(
        processCost,
        marginPercent,
        laborCost,
        processErrorCost,
      ) +
      supplyPriceFromValue(supplyValue, errorMarginPercent) +
      packagingPriceFromValue(packagingValue);
  }
}

export function impresion3DMargin(margins: Parameters<typeof getMarginForService>[1]): number {
  return getMarginForService(ServiceType.IMPRESION_3D, margins);
}

const NO_SUPPLY_LINES: EstampadoSupplyLine[] = [];

/**
 * Insumos que se muestran en una línea: los propios de la línea o, si es un
 * combo del catálogo sin insumos copiados, los `supplies` del combo.
 */
export function lineSuppliesForDisplay(
  line: Pick<OrderLineDraft, 'estampadoSupplies'>,
  product: { supplies?: EstampadoSupplyLine[] } | null | undefined,
): EstampadoSupplyLine[] {
  if (line.estampadoSupplies?.length) return line.estampadoSupplies;
  // Referencia estable: un arreglo nuevo por ciclo rompe [ngModel] (bucle de detección).
  return product?.supplies?.length ? product.supplies : NO_SUPPLY_LINES;
}
