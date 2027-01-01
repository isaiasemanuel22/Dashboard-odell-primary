import { EstampadoSupplyLine } from '../../core/models';
import { normalizeEstampadoSupplies } from './estampado.helpers';
import {
  clampErrorMarginPercent,
  packagingPriceFromValue,
  supplyErrorFromValue,
  supplyPriceFromValue,
} from './supply-line-value.util';

/**
 * Ganancia por ítem del producto (§16.6). Funciones puras.
 * Misma fórmula que backend/src/products/price-items.util.ts.
 *
 * Total de un ítem = round(costo × (1 + %/100)). Sin % guardado el total es
 * exactamente el de la fórmula de siempre (insumos × 2 + error, packaging
 * × 1,25, margen del área, precio de lista de la pieza).
 */

export interface PriceItem {
  /** Id de la línea (o de la pieza / del proceso). */
  id: string;
  /** Costo vigente del ítem. */
  cost: number;
  /** % de ganancia que se aplica (guardado o por defecto); null si el costo es 0. */
  percent: number | null;
  /** Total del ítem. */
  total: number;
  /** true si el ítem tiene un % guardado. */
  adjusted: boolean;
  /** Insumos: margen de error incluido en `cost` (§16.3). */
  errorCost?: number;
}

export interface PriceItemsResult {
  /** Suma de totales, con la fórmula de siempre para las líneas sin ajuste. */
  total: number;
  items: PriceItem[];
}

const MAX_PERCENT = 999;

export function clampMarginPercent(percent: number): number {
  return Math.min(Math.max(Number(percent) || 0, 0), MAX_PERCENT);
}

function hasAdjustment(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Total = round(costo × (1 + %/100)). */
export function totalFromPercent(cost: number, percent: number): number {
  const base = Number(cost) || 0;
  return Math.round(base * (1 + clampMarginPercent(percent) / 100));
}

/**
 * Total del proceso (§16.1.1, 2026-12-11): el margen de error del proceso no
 * lleva el % de ganancia. Total = round((costo − error) × (1 + %/100) + error).
 * `cost` incluye el error.
 */
export function processTotalFromPercent(
  cost: number,
  percent: number,
  errorCost = 0,
): number {
  const base = Math.max(Number(cost) || 0, 0);
  const error = Math.min(Math.max(Number(errorCost) || 0, 0), base);
  return Math.round(
    (base - error) * (1 + clampMarginPercent(percent) / 100) + error,
  );
}

/** Inverso de processTotalFromPercent; null si el costo sin error es 0. */
export function processPercentFromTotal(
  cost: number,
  total: number,
  errorCost = 0,
): number | null {
  const base = Math.max(Number(cost) || 0, 0);
  const error = Math.min(Math.max(Number(errorCost) || 0, 0), base);
  const marginBase = base - error;
  if (marginBase <= 0) return null;
  return (((Number(total) || 0) - error) / marginBase - 1) * 100;
}

/** % que lleva del costo al total; null si el costo es 0. */
export function percentFromTotal(cost: number, total: number): number | null {
  const base = Number(cost) || 0;
  if (base <= 0) return null;
  return ((Number(total) || 0) / base - 1) * 100;
}

/** Reparte la diferencia entre la suma de filas y el objetivo en la fila más grande. */
function settleRows(items: PriceItem[], target: number): void {
  const candidates = items.filter((item) => !item.adjusted);
  if (!candidates.length) return;
  const diff = target - candidates.reduce((sum, item) => sum + item.total, 0);
  if (diff === 0) return;
  const biggest = candidates.reduce((best, item) =>
    item.total > best.total ? item : best,
  );
  biggest.total += diff;
  biggest.percent = percentFromTotal(biggest.cost, biggest.total);
}

interface ValuedLine {
  line: EstampadoSupplyLine;
  value: number;
}

function valuedLines(
  lines: EstampadoSupplyLine[] | undefined,
  unitPriceOf: (supplyId: string) => number,
): ValuedLine[] {
  const result: ValuedLine[] = [];
  for (const line of normalizeEstampadoSupplies(lines)) {
    const unit = Number(unitPriceOf(line.supplyId)) || 0;
    if (unit <= 0) continue;
    result.push({ line, value: unit * line.quantity });
  }
  return result;
}

/**
 * Insumos del producto. Costo de la línea = valor + error. Las líneas sin
 * ajuste suman supplyPriceFromValue(Σ valores, %error) (idéntico a hoy); las
 * ajustadas suman round(costo × (1 + %/100)).
 */
export function supplyPriceItems(
  lines: EstampadoSupplyLine[] | undefined,
  unitPriceOf: (supplyId: string) => number,
  errorMarginPercent = 0,
): PriceItemsResult {
  const errorPercent = clampErrorMarginPercent(errorMarginPercent);
  const valued = valuedLines(lines, unitPriceOf);
  const items: PriceItem[] = [];
  let defaultValue = 0;
  let adjustedTotal = 0;

  for (const { line, value } of valued) {
    const rounded = Math.round(value);
    const errorCost = supplyErrorFromValue(value, errorPercent);
    const cost = rounded + errorCost;
    if (hasAdjustment(line.marginPercent)) {
      const percent = clampMarginPercent(line.marginPercent);
      const total = totalFromPercent(cost, percent);
      adjustedTotal += total;
      items.push({
        id: line.id,
        cost,
        percent,
        total,
        adjusted: true,
        errorCost,
      });
    } else {
      defaultValue += value;
      const total = supplyPriceFromValue(value, errorPercent);
      items.push({
        id: line.id,
        cost,
        percent: percentFromTotal(cost, total),
        total,
        adjusted: false,
        errorCost,
      });
    }
  }

  const defaultTotal = supplyPriceFromValue(
    Math.round(defaultValue),
    errorPercent,
  );
  settleRows(items, defaultTotal);
  return { total: defaultTotal + adjustedTotal, items };
}

/**
 * Packaging del producto. Costo = valor. Por defecto 25 %: las líneas sin
 * ajuste suman packagingPriceFromValue(Σ valores + extraValue). `extraValue` es
 * el packaging de las piezas (§27.4), que no se ajusta.
 */
export function packagingPriceItems(
  lines: EstampadoSupplyLine[] | undefined,
  unitPriceOf: (supplyId: string) => number,
  extraValue = 0,
): PriceItemsResult {
  const valued = valuedLines(lines, unitPriceOf);
  const items: PriceItem[] = [];
  let defaultValue = Number(extraValue) || 0;
  let adjustedTotal = 0;
  let defaultItemsValue = 0;

  for (const { line, value } of valued) {
    const cost = Math.round(value);
    if (hasAdjustment(line.marginPercent)) {
      const percent = clampMarginPercent(line.marginPercent);
      const total = totalFromPercent(cost, percent);
      adjustedTotal += total;
      items.push({ id: line.id, cost, percent, total, adjusted: true });
    } else {
      defaultItemsValue += value;
      const total = packagingPriceFromValue(value);
      items.push({
        id: line.id,
        cost,
        percent: percentFromTotal(cost, total),
        total,
        adjusted: false,
      });
    }
  }

  defaultValue += Math.round(defaultItemsValue);
  const defaultTotal = packagingPriceFromValue(defaultValue);
  // Las filas por línea reparten solo la parte propia; lo de las piezas queda aparte.
  settleRows(items, packagingPriceFromValue(Math.round(defaultItemsValue)));
  return { total: defaultTotal + adjustedTotal, items };
}

/**
 * Proceso (material, luz, máquina, error; sin mano de obra). Por defecto el
 * margen del área de Ajustes; `adjustPercent` lo reemplaza. El % se aplica
 * sin el margen de error (`errorCost`), que se suma tal cual (§16.1.1).
 */
export function processPriceItem(
  costWithoutLabor: number,
  areaMarginPercent: number,
  adjustPercent?: number | null,
  errorCost = 0,
): PriceItem {
  const cost = Math.max(Number(costWithoutLabor) || 0, 0);
  const adjusted = hasAdjustment(adjustPercent);
  const percent = clampMarginPercent(
    adjusted ? adjustPercent : areaMarginPercent,
  );
  return {
    id: 'process',
    cost,
    percent: cost > 0 ? percent : null,
    total: processTotalFromPercent(cost, percent, errorCost),
    adjusted,
  };
}

/**
 * Pieza de combo. Sin ajuste vale su precio de lista sin packaging
 * (`defaultTotal`); con ajuste, round(costo × (1 + %/100)).
 */
export function pieceTotal(
  cost: number,
  defaultTotal: number,
  adjustPercent?: number | null,
): number {
  if (!hasAdjustment(adjustPercent)) return defaultTotal;
  return totalFromPercent(cost, adjustPercent);
}
