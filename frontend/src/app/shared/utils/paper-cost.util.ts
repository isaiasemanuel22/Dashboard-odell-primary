import { PaperType } from '../../core/models';
import {
  PaperReferenceSheet,
  PaperReferenceSheets,
} from '../../core/models';

export const DEFAULT_PAPER_REFERENCE_SHEET_CM = {
  widthCm: 60,
  lengthCm: 100,
} as const;

export function calculatePaperCostFromPricePerSqm(
  pricePerSqm: number,
  widthCm: number,
  lengthCm: number,
): number {
  const width = Number(widthCm) || 0;
  const length = Number(lengthCm) || 0;
  const price = Number(pricePerSqm) || 0;
  if (width <= 0 || length <= 0 || price <= 0) {
    return 0;
  }

  return Math.round((width * length) / 10000 * price);
}

/** True si la medida entra en el pliego en alguna orientación. */
export function printFitsReferenceSheet(
  sheet: PaperReferenceSheet,
  widthCm: number,
  lengthCm: number,
): boolean {
  const w = Number(widthCm) || 0;
  const l = Number(lengthCm) || 0;
  if (w <= 0 || l <= 0 || sheet.widthCm <= 0 || sheet.lengthCm <= 0) {
    return true;
  }
  return (
    (w <= sheet.widthCm && l <= sheet.lengthCm) ||
    (w <= sheet.lengthCm && l <= sheet.widthCm)
  );
}

export function pricePerSqmFromReferenceSheet(
  sheet: PaperReferenceSheet,
): number {
  const areaSqm = (sheet.widthCm * sheet.lengthCm) / 10000;
  if (areaSqm <= 0) return 0;
  return Math.round(sheet.price / areaSqm);
}

export function referenceSheetFromPricePerSqm(
  pricePerSqm: number,
  widthCm: number = DEFAULT_PAPER_REFERENCE_SHEET_CM.widthCm,
  lengthCm: number = DEFAULT_PAPER_REFERENCE_SHEET_CM.lengthCm,
): PaperReferenceSheet {
  const areaSqm = (widthCm * lengthCm) / 10000;
  return {
    widthCm,
    lengthCm,
    price: Math.round(Math.max(pricePerSqm, 0) * areaSqm),
  };
}

export function paperReferenceKey(
  paperType: PaperType,
): keyof PaperReferenceSheets {
  switch (paperType) {
    case PaperType.SUBLIMACION:
      return 'sublimacion';
    case PaperType.DTF:
      return 'dtf';
    case PaperType.DTF_UV:
      return 'dtfUv';
    default:
      return 'dtf';
  }
}

export function normalizePaperReferenceSheets(
  raw: Partial<PaperReferenceSheets> | undefined,
  paperPricesPerSqm: PaperReferenceSheets extends never
    ? never
    : { sublimacion: number; dtf: number; dtfUv: number },
): PaperReferenceSheets {
  const fallback = {
    sublimacion: referenceSheetFromPricePerSqm(paperPricesPerSqm.sublimacion),
    dtf: referenceSheetFromPricePerSqm(paperPricesPerSqm.dtf),
    dtfUv: referenceSheetFromPricePerSqm(paperPricesPerSqm.dtfUv),
  };

  return {
    sublimacion: normalizePaperReferenceSheet(raw?.sublimacion, fallback.sublimacion),
    dtf: normalizePaperReferenceSheet(raw?.dtf, fallback.dtf),
    dtfUv: normalizePaperReferenceSheet(raw?.dtfUv, fallback.dtfUv),
  };
}

function normalizePaperReferenceSheet(
  raw: Partial<PaperReferenceSheet> | undefined,
  fallback: PaperReferenceSheet,
): PaperReferenceSheet {
  if (!raw) return fallback;

  const widthCm = Number(raw.widthCm) || fallback.widthCm;
  const lengthCm = Number(raw.lengthCm) || fallback.lengthCm;
  const price =
    raw.price != null && Number.isFinite(Number(raw.price))
      ? Number(raw.price)
      : fallback.price;

  return { widthCm, lengthCm, price };
}
