import { ServiceType } from '../../core/models';
import { calculateLinePriceTotal } from './order.helpers';
import { resolveLinePrintUnitPrice } from './design-print.util';
import { isDesignService } from './service-type.util';

/**
 * Costo, % de ganancia y total por línea de presupuesto / pedido (§16.6).
 * Funciones puras. % = (total − costo) ÷ costo (margen sobre el costo).
 *
 * Diseño y modelado: el costo del diseño (`unitCost`) se cuenta UNA vez por
 * línea, igual que su precio; si la línea lleva impresión, la impresión
 * (`printUnitCost`) se cuenta por unidad. Resto de las líneas: costo × cantidad.
 */

export interface LineProfitInput {
  serviceType?: ServiceType;
  quantity: number;
  unitPrice: number;
  /** Costo unitario (en diseño/modelado, el del diseño completo). */
  unitCost?: number;
  listUnitPrice?: number;
  unitPriceManual?: boolean;
  designUnitPrice?: number;
  includesPrint?: boolean;
  printUnitCost?: number;
  printUnitPrice?: number;
}

export interface LineProfit {
  cost: number;
  /** null si el costo es 0. */
  percent: number | null;
  total: number;
  profit: number;
}

export interface DocumentProfitSummary {
  lines: LineProfit[];
  /** Suma de totales de línea, antes del descuento general. */
  subtotal: number;
  /** Costo total de las líneas. */
  cost: number;
  /** Descuento general en pesos. */
  discount: number;
  /** Comisión de cobro en pesos. */
  commission: number;
  /** Total a cobrar = subtotal − descuento. */
  total: number;
  /** total − comisión − costo. */
  finalProfit: number;
  /** finalProfit ÷ costo × 100; null si el costo es 0. */
  finalPercent: number | null;
}

function isDesignLine(item: Pick<LineProfitInput, 'serviceType'>): boolean {
  return !!item.serviceType && isDesignService(item.serviceType);
}

function positiveQuantity(item: Pick<LineProfitInput, 'quantity'>): number {
  return Math.max(Math.trunc(Number(item.quantity) || 0), 0);
}

/** Costo de la línea completa (sin redondear). */
export function lineCost(item: LineProfitInput): number {
  const quantity = Math.max(Number(item.quantity) || 0, 0);
  const unitCost = Math.max(Number(item.unitCost) || 0, 0);
  if (isDesignLine(item)) {
    // Sin printUnitCost (ítems guardados) la impresión se cobra al costo.
    const printCost = item.includesPrint
      ? Math.max(
          Number(item.printUnitCost ?? resolveLinePrintUnitPrice(item)) || 0,
          0,
        )
      : 0;
    return unitCost + printCost * quantity;
  }
  return unitCost * quantity;
}

/** Total de la línea (antes del descuento general). */
export function lineTotal(item: LineProfitInput): number {
  return calculateLinePriceTotal({
    serviceType: item.serviceType as ServiceType,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    designUnitPrice: item.designUnitPrice,
    includesPrint: item.includesPrint,
    printUnitPrice: item.printUnitPrice,
  });
}

/** % de ganancia sobre el costo; null si el costo es 0. */
export function linePercent(item: LineProfitInput): number | null {
  const cost = lineCost(item);
  if (cost <= 0) return null;
  return (lineTotal(item) / cost - 1) * 100;
}

/** Con costo 0 no hay % que editar: solo el total. */
export function isLinePercentEditable(item: LineProfitInput): boolean {
  return lineCost(item) > 0;
}

/** Fija el total de la línea como precio manual (sin lista ni mayorista). */
export function applyLineTotal<T extends LineProfitInput>(
  item: T,
  total: number,
): T {
  const target = Math.max(Math.round(Number(total) || 0), 0);
  const quantity = positiveQuantity(item);
  const next: T = { ...item, unitPriceManual: true };
  delete next.listUnitPrice;

  if (isDesignLine(item)) {
    if (item.includesPrint) {
      // Solo cambia la parte de diseño: la impresión por unidad queda igual.
      const print = resolveLinePrintUnitPrice(item);
      const design = Math.max(target - quantity * print, 0);
      next.designUnitPrice = design;
      next.unitPrice = design + print;
    } else {
      next.designUnitPrice = target;
      next.unitPrice = target;
    }
    return next;
  }

  next.unitPrice = quantity > 0 ? Math.round(target / quantity) : target;
  return next;
}

/** Fija el % de ganancia: total = round(costo × (1 + %/100)). */
export function applyLinePercent<T extends LineProfitInput>(
  item: T,
  percent: number,
): T {
  const cost = lineCost(item);
  if (cost <= 0) return item;
  const safe = Math.max(Number(percent) || 0, -100);
  return applyLineTotal(item, Math.round(cost * (1 + safe / 100)));
}

export function lineProfit(item: LineProfitInput): LineProfit {
  const cost = lineCost(item);
  const total = lineTotal(item);
  return {
    cost,
    percent: cost > 0 ? (total / cost - 1) * 100 : null,
    total,
    profit: total - cost,
  };
}

/**
 * Resumen del documento. `discount` y `commission` son montos en pesos
 * (el descuento sale de calculateOrderDiscount).
 */
export function documentProfitSummary(
  items: LineProfitInput[],
  options: { discount?: number; commission?: number } = {},
): DocumentProfitSummary {
  const lines = items.map(lineProfit);
  const subtotal = lines.reduce((sum, l) => sum + l.total, 0);
  const cost = lines.reduce((sum, l) => sum + l.cost, 0);
  const discount = Math.min(
    Math.max(Number(options.discount) || 0, 0),
    subtotal,
  );
  const commission = Math.max(Number(options.commission) || 0, 0);
  const total = Math.max(subtotal - discount, 0);
  const finalProfit = total - commission - cost;
  return {
    lines,
    subtotal,
    cost,
    discount,
    commission,
    total,
    finalProfit,
    finalPercent: cost > 0 ? (finalProfit / cost) * 100 : null,
  };
}
