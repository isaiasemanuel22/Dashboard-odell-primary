import { EstampadoSupplyLine } from '../../core/models';
import { normalizeEstampadoSupplies } from './estampado.helpers';
import {
  PriceItem,
  clampMarginPercent,
  packagingPriceItems,
  percentFromTotal,
  pieceTotal,
  processPriceItem,
  supplyPriceItems,
} from './price-items.util';

/**
 * Filas de la tabla «Ítem | Costo | % | Total» del producto (§16.6).
 * Función pura: el formulario y el detalle le pasan los datos ya resueltos
 * y usan las mismas fórmulas que el backend (`price-items.util`).
 */

export type PriceRowKind = 'supply' | 'packaging' | 'piece' | 'process' | 'labor';

export interface PriceRowChild {
  label: string;
  cost: number;
}

export interface PriceRow {
  /** Clave única de la fila. */
  key: string;
  kind: PriceRowKind;
  /** Id de la línea (insumo/packaging), índice de la pieza o «process». */
  refId: string;
  name: string;
  detail: string | null;
  cost: number;
  percent: number | null;
  total: number;
  /** Tiene un % guardado. */
  adjusted: boolean;
  /** Se puede cambiar el % o el total (con costo mayor a 0). */
  editable: boolean;
  /** Desglose en gris debajo de la fila (solo el proceso). */
  children: PriceRowChild[];
  /**
   * Proceso: margen de error incluido en `cost`. El % no se le aplica: se
   * suma tal cual al total (§16.1.1, 2026-12-11).
   */
  errorCost?: number;
}

export interface PriceRowPiece {
  /** Posición de la pieza en el combo. */
  index: number;
  name: string;
  quantity: number;
  /** Costo unitario sin packaging. */
  unitCost: number;
  /** Precio de lista unitario sin packaging. */
  listUnitPrice: number;
  marginPercent?: number | null;
}

export interface PriceRowsInput {
  supplyLines?: EstampadoSupplyLine[];
  packagingLines?: EstampadoSupplyLine[];
  /** Valor del packaging de las piezas (combo con «Sumar el packaging»). */
  packagingExtraValue?: number;
  unitPriceOf: (supplyId: string) => number;
  supplyName: (supplyId: string) => string;
  errorMarginPercent: number;
  pieces?: PriceRowPiece[];
  /** Impresión / proceso: costo sin mano de obra ni insumos ni packaging. */
  process?: {
    cost: number;
    /** Margen de error del proceso (incluido en `cost`); va sin el %. */
    errorCost?: number;
    areaMarginPercent: number;
    adjustPercent?: number | null;
    children?: PriceRowChild[];
    name?: string;
  } | null;
  /** Mano de obra: suma al total (precio) y a la ganancia, no al costo. */
  laborCost?: number;
  laborName?: string;
}

export interface PriceRowsResult {
  rows: PriceRow[];
  /** Suma de costos de las filas. */
  cost: number;
  /** Suma de totales = precio de lista calculado. */
  total: number;
  profit: number;
  profitPercent: number | null;
}

/** true si alguna línea tiene un % de ganancia guardado (§16.6). */
export function hasAdjustedLine(
  lines: EstampadoSupplyLine[] | undefined,
): boolean {
  return (lines ?? []).some(
    (line) =>
      typeof line.marginPercent === 'number' &&
      Number.isFinite(line.marginPercent),
  );
}

/** Copia de las líneas con el % de la línea `id` cambiado (null lo borra). */
export function withLinePercent(
  lines: EstampadoSupplyLine[],
  id: string,
  percent: number | null,
): EstampadoSupplyLine[] {
  return lines.map((line) => {
    if (line.id !== id) return line;
    const next = { ...line };
    if (percent === null) {
      delete next.marginPercent;
    } else {
      next.marginPercent = clampMarginPercent(percent);
    }
    return next;
  });
}

function lineRows(
  kind: 'supply' | 'packaging',
  lines: EstampadoSupplyLine[] | undefined,
  items: PriceItem[],
  input: PriceRowsInput,
): PriceRow[] {
  const normalized = normalizeEstampadoSupplies(lines);
  return items.map((item) => {
    const line = normalized.find((candidate) => candidate.id === item.id);
    return {
      key: `${kind}-${item.id}`,
      kind,
      refId: item.id,
      name: line ? input.supplyName(line.supplyId) : 'Insumo',
      detail: null,
      cost: item.cost,
      percent: item.percent,
      total: item.total,
      adjusted: item.adjusted,
      editable: item.cost > 0,
      children: [],
    };
  });
}

export function buildPriceRows(input: PriceRowsInput): PriceRowsResult {
  const rows: PriceRow[] = [];

  for (const piece of input.pieces ?? []) {
    const quantity = Math.max(1, Number(piece.quantity) || 1);
    const unitCost = Math.max(0, Number(piece.unitCost) || 0);
    const adjusted =
      typeof piece.marginPercent === 'number' &&
      Number.isFinite(piece.marginPercent);
    const unitTotal = pieceTotal(
      unitCost,
      Number(piece.listUnitPrice) || 0,
      piece.marginPercent,
    );
    const cost = Math.round(unitCost * quantity);
    const total = unitTotal * quantity;
    rows.push({
      key: `piece-${piece.index}`,
      kind: 'piece',
      refId: String(piece.index),
      name: piece.name,
      detail: `× ${quantity}`,
      cost,
      percent: adjusted
        ? clampMarginPercent(piece.marginPercent as number)
        : percentFromTotal(cost, total),
      total,
      adjusted,
      editable: cost > 0,
      children: [],
    });
  }

  if (input.process && input.process.cost > 0) {
    const item = processPriceItem(
      input.process.cost,
      input.process.areaMarginPercent,
      input.process.adjustPercent,
      input.process.errorCost ?? 0,
    );
    rows.push({
      key: 'process',
      kind: 'process',
      refId: 'process',
      name: input.process.name ?? 'Impresión / proceso',
      detail: null,
      cost: item.cost,
      percent: item.percent,
      total: item.total,
      adjusted: item.adjusted,
      editable: item.cost > 0,
      children: input.process.children ?? [],
      errorCost: Math.max(0, Number(input.process.errorCost) || 0),
    });
  }

  const supplies = supplyPriceItems(
    input.supplyLines,
    input.unitPriceOf,
    input.errorMarginPercent,
  );
  rows.push(...lineRows('supply', input.supplyLines, supplies.items, input));

  const extraValue = Math.max(0, Number(input.packagingExtraValue) || 0);
  const packaging = packagingPriceItems(
    input.packagingLines,
    input.unitPriceOf,
    extraValue,
  );
  const packagingRows = lineRows(
    'packaging',
    input.packagingLines,
    packaging.items,
    input,
  );
  rows.push(...packagingRows);
  const ownPackagingTotal = packagingRows.reduce(
    (sum, row) => sum + row.total,
    0,
  );
  if (extraValue > 0) {
    const cost = Math.round(extraValue);
    const total = packaging.total - ownPackagingTotal;
    rows.push({
      key: 'packaging-pieces',
      kind: 'packaging',
      refId: 'pieces',
      name: 'Packaging de las piezas',
      detail: null,
      cost,
      percent: percentFromTotal(cost, total),
      total,
      adjusted: false,
      editable: false,
      children: [],
    });
  }

  // Mano de obra: se cobra sin margen pero no es costo; entera a la ganancia
  // (§16.1.1, 2026-12-13). Costo 0, total = mano de obra.
  const labor = Math.max(0, Math.round(Number(input.laborCost) || 0));
  if (labor > 0) {
    rows.push({
      key: 'labor',
      kind: 'labor',
      refId: 'labor',
      name: input.laborName ?? 'Mano de obra',
      detail: 'va a la ganancia',
      cost: 0,
      percent: null,
      total: labor,
      adjusted: false,
      editable: false,
      children: [],
    });
  }

  const cost = rows.reduce((sum, row) => sum + row.cost, 0);
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  return {
    rows,
    cost,
    total,
    profit: total - cost,
    profitPercent: percentFromTotal(cost, total),
  };
}
