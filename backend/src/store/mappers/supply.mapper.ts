import { Prisma } from '@prisma/client';
import { Supply } from '../../common/interfaces';
import { fromJson, toInputJson } from '../../prisma/json.util';
import { normalizeSupplyCategory } from '../../supplies/supply-category.util';
import { normalizeSupplyPriceHistory } from '../../supplies/supply-price-history.util';

export function mapSupplyFromDb(row: {
  id: string;
  name: string;
  category?: string | null;
  filamentType: string | null;
  resinType: string | null;
  brandId?: string | null;
  unit: string;
  quantity: number;
  minStock: number;
  unitPrice: number;
  priceFromSettings: boolean;
  supplier: string | null;
  supplierId?: string | null;
  spoolGrams?: number | null;
  colorId?: string | null;
  priceHistory?: unknown;
  characteristics?: Prisma.JsonValue;
  updatedAt: Date;
}): Supply {
  return {
    id: row.id,
    name: row.name,
    category: normalizeSupplyCategory(row.category ?? undefined),
    filamentType: row.filamentType as Supply['filamentType'],
    resinType: row.resinType as Supply['resinType'],
    brandId: row.brandId ?? undefined,
    unit: row.unit,
    quantity: row.quantity,
    minStock: row.minStock,
    unitPrice: row.unitPrice,
    priceFromSettings: row.priceFromSettings,
    supplier: row.supplier ?? undefined,
    supplierId: row.supplierId ?? undefined,
    spoolGrams: row.spoolGrams ?? null,
    colorId: row.colorId ?? undefined,
    priceHistory: normalizeSupplyPriceHistory(fromJson(row.priceHistory ?? [])),
    characteristics: row.characteristics
      ? fromJson<Supply['characteristics']>(row.characteristics)
      : undefined,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapSupplyToDb(supply: Supply) {
  return {
    id: supply.id,
    name: supply.name,
    category: supply.category,
    filamentType: supply.filamentType ?? null,
    resinType: supply.resinType ?? null,
    brandId: supply.brandId ?? null,
    unit: supply.unit,
    quantity: supply.quantity,
    minStock: supply.minStock,
    unitPrice: supply.unitPrice,
    priceFromSettings: supply.priceFromSettings,
    supplier: supply.supplier ?? null,
    supplierId: supply.supplierId ?? null,
    spoolGrams: supply.spoolGrams ?? null,
    colorId: supply.colorId ?? null,
    priceHistory: toInputJson(
      normalizeSupplyPriceHistory(supply.priceHistory ?? []),
    ),
    // undefined dejaría la columna como estaba: para quitarlas va DbNull.
    characteristics: supply.characteristics?.length
      ? toInputJson(supply.characteristics)
      : Prisma.DbNull,
    updatedAt: new Date(supply.updatedAt),
  };
}
