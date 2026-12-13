import {
  ProductType,
  ServiceProfitMargins,
  ServiceType,
} from '../../core/models';
import { LEGACY_DESIGN_SERVICE } from './service-type.util';

export const DEFAULT_PROFIT_MARGINS: ServiceProfitMargins = {
  impresion_3d: 40,
  diseno_grafico: 50,
  modelado: 50,
  estampado: 35,
};

function readMargin(
  raw: Record<string, ServiceProfitMargins | number | undefined>,
  key: keyof ServiceProfitMargins,
): number | undefined {
  const value = raw[key];
  if (value === undefined || value === null || value === ('' as unknown)) {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return Math.min(Math.max(parsed, 0), 999);
}

function readLegacyDesignMargin(
  raw: Record<string, ServiceProfitMargins | number | undefined>,
): number | undefined {
  const value = raw[LEGACY_DESIGN_SERVICE as keyof ServiceProfitMargins];
  if (value === undefined || value === null || value === ('' as unknown)) {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return Math.min(Math.max(parsed, 0), 999);
}

export function normalizeProfitMargins(raw: unknown): ServiceProfitMargins {
  const source =
    raw && typeof raw === 'object'
      ? (raw as Record<string, ServiceProfitMargins | number | undefined>)
      : {};
  const legacyDiseno = readLegacyDesignMargin(source);

  return {
    impresion_3d:
      readMargin(source, ServiceType.IMPRESION_3D) ??
      DEFAULT_PROFIT_MARGINS.impresion_3d,
    diseno_grafico:
      readMargin(source, ServiceType.DISENO_GRAFICO) ??
      legacyDiseno ??
      DEFAULT_PROFIT_MARGINS.diseno_grafico,
    modelado:
      readMargin(source, ServiceType.MODELADO) ??
      legacyDiseno ??
      DEFAULT_PROFIT_MARGINS.modelado,
    estampado:
      readMargin(source, ServiceType.ESTAMPADO) ??
      DEFAULT_PROFIT_MARGINS.estampado,
  };
}

export function getMarginForService(
  service: ServiceType,
  margins: ServiceProfitMargins,
): number {
  const normalized = normalizeProfitMargins(margins);
  return normalized[service as keyof ServiceProfitMargins] ?? 0;
}

export function getMarginForProductType(
  type: ProductType,
  margins: ServiceProfitMargins,
): number {
  const normalized = normalizeProfitMargins(margins);
  switch (type) {
    case ProductType.FDM:
    case ProductType.RESINA:
    case ProductType.COMBO:
      return normalized[ServiceType.IMPRESION_3D];
    case ProductType.ESTAMPADO:
      return normalized[ServiceType.ESTAMPADO];
    default:
      return 0;
  }
}

export function marginLabelForProductType(type: ProductType): string {
  switch (type) {
    case ProductType.ESTAMPADO:
      return 'Estampado';
    case ProductType.FDM:
    case ProductType.RESINA:
    case ProductType.COMBO:
    default:
      return 'Impresión 3D';
  }
}

/**
 * Precio = (costo sin error) × (1 + markup%/100) + error + mano de obra
 * (§16.1.1, 2026-12-11 y 2026-12-13). `cost` es el costo del proceso SIN
 * mano de obra (la mano de obra no es costo: se cobra y queda en la
 * ganancia) e incluye `errorCost`, que va sin el margen del área. El % es
 * ganancia sobre costo.
 * Misma fórmula que CostCalculatorService.priceFromCostAndMargin (backend).
 */
export function priceFromCostAndMargin(
  cost: number,
  marginPercent: number,
  laborCost = 0,
  errorCost = 0,
): number {
  const markup = Math.min(Math.max(Number(marginPercent) || 0, 0), 999);
  const safeCost = Math.max(Number(cost) || 0, 0);
  const labor = Math.max(Number(laborCost) || 0, 0);
  if (safeCost <= 0 && labor <= 0) return 0;
  const error = Math.min(Math.max(Number(errorCost) || 0, 0), safeCost);
  return Math.round(
    (safeCost - error) * (1 + markup / 100) + error + labor,
  );
}

/**
 * Costo del desglose: material + purga + luz + máquina + error. La mano de
 * obra no es costo (§16.1.1, 2026-12-13): no se suma.
 */
export function totalCostFromBreakdown(breakdown: {
  materialCost: number;
  purgeCost?: number;
  energyCost: number;
  machineCost: number;
  errorMarginCost: number;
  laborCost: number;
  totalCost?: number;
}): number {
  if (Number(breakdown.totalCost) > 0) {
    return Math.round(Number(breakdown.totalCost));
  }
  return Math.round(
    (Number(breakdown.materialCost) || 0) +
      (Number(breakdown.purgeCost) || 0) +
      (Number(breakdown.energyCost) || 0) +
      (Number(breakdown.machineCost) || 0) +
      (Number(breakdown.errorMarginCost) || 0),
  );
}

/** Inverso de priceFromCostAndMargin: estima costo desde precio y margen del servicio. */
export function costFromPriceAndMargin(
  price: number,
  marginPercent: number,
): number {
  const markup = Math.min(Math.max(Number(marginPercent) || 0, 0), 999);
  if (price <= 0) return 0;
  if (markup === 0) return Math.round(price);
  return Math.round(price / (1 + markup / 100));
}

export function calculateErrorMarginCost(
  materialCost: number,
  energyCost: number,
  machineCost: number,
  errorMarginPercent: number,
  purgeCost = 0,
): number {
  const percent = Math.min(
    Math.max(Number(errorMarginPercent) || 0, 0),
    100,
  );
  if (percent === 0) return 0;
  const base =
    materialCost +
    Math.max(0, Number(purgeCost) || 0) +
    energyCost +
    machineCost;
  return Math.round(base * (percent / 100));
}

export function resolveProductPrice(
  input: {
    type: ProductType;
    components?: { productId: string; quantity: number }[];
    suggestedPrice?: number | null;
    /** % de ganancia guardado del proceso; sin valor, el margen del área (§16.6). */
    processMarginPercent?: number | null;
    price?: number;
  },
  cost: number,
  margins: ServiceProfitMargins,
  laborCost = 0,
  errorCost = 0,
): number {
  if (
    input.suggestedPrice != null &&
    Number(input.suggestedPrice) > 0
  ) {
    return Number(input.suggestedPrice);
  }

  const saved = input.processMarginPercent;
  const margin =
    typeof saved === 'number' && Number.isFinite(saved)
      ? saved
      : getMarginForProductType(input.type, margins);
  if (cost > 0 || Number(laborCost) > 0) {
    return priceFromCostAndMargin(cost, margin, laborCost, errorCost);
  }

  return Number(input.price) || 0;
}
