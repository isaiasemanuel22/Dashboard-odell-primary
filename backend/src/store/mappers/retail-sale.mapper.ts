import { PaymentMethod, TreasuryAccount } from '../../common/enums';
import { Prisma } from '@prisma/client';
import { RetailSale, RetailSaleItem } from '../../common/interfaces';
import { fromJson, jsonOrNull } from '../../prisma/json.util';
import {
  invoiceFromColumns,
  invoiceToColumns,
} from '../../settings/integrations.util';
import { defaultAccountForMethod } from '../../treasury/treasury-account.util';

function normalizeMethod(value?: string | null): PaymentMethod | undefined {
  if (!value) return undefined;
  return Object.values(PaymentMethod).includes(value as PaymentMethod)
    ? (value as PaymentMethod)
    : undefined;
}

function normalizeAccount(value?: string | null): TreasuryAccount | undefined {
  if (!value) return undefined;
  return Object.values(TreasuryAccount).includes(value as TreasuryAccount)
    ? (value as TreasuryAccount)
    : undefined;
}

export function mapRetailSaleItemFromDb(item: {
  productId: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  characteristics?: Prisma.JsonValue;
}): RetailSaleItem {
  return {
    ...(Array.isArray(item.characteristics) && item.characteristics.length
      ? {
          characteristics: fromJson<RetailSaleItem['characteristics']>(
            item.characteristics,
          ),
        }
      : {}),
    productId: item.productId ?? undefined,
    productName: item.productName,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: item.lineTotal,
  };
}

export function mapRetailSaleFromDb(row: {
  id: string;
  total: number;
  discountPercent?: number;
  discountAmount?: number;
  lossReason?: string | null;
  lossReasonNote?: string | null;
  notes: string | null;
  method?: string | null;
  account?: string | null;
  fee?: number | null;
  invoiceType?: string | null;
  invoiceNumber?: string | null;
  invoicedAt?: Date | null;
  fairId?: string | null;
  soldAt: Date;
  createdAt: Date;
  items: Array<{
    productId: string | null;
    productName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
}): RetailSale {
  const method = normalizeMethod(row.method) ?? PaymentMethod.EFECTIVO;
  const account =
    normalizeAccount(row.account) ?? defaultAccountForMethod(method);

  return {
    id: row.id,
    total: row.total,
    discountPercent: row.discountPercent ?? 0,
    discountAmount: row.discountAmount ?? 0,
    lossReason: row.lossReason ?? undefined,
    lossReasonNote: row.lossReasonNote ?? undefined,
    notes: row.notes ?? undefined,
    method,
    account,
    fee: row.fee ?? 0,
    invoice: invoiceFromColumns(row),
    fairId: row.fairId ?? undefined,
    soldAt: row.soldAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    items: row.items.map((item) => mapRetailSaleItemFromDb(item)),
  };
}

export function mapRetailSaleToDb(sale: RetailSale) {
  const method = sale.method ?? PaymentMethod.EFECTIVO;
  return {
    id: sale.id,
    total: sale.total,
    discountPercent: sale.discountPercent ?? 0,
    discountAmount: sale.discountAmount ?? 0,
    lossReason: sale.lossReason ?? null,
    lossReasonNote: sale.lossReasonNote ?? null,
    notes: sale.notes ?? null,
    method,
    account: sale.account ?? defaultAccountForMethod(method),
    fee: sale.fee ?? 0,
    ...invoiceToColumns(sale.invoice),
    fairId: sale.fairId ?? null,
    soldAt: new Date(sale.soldAt),
    createdAt: new Date(sale.createdAt),
  };
}

export function mapRetailSaleItemToDb(
  saleId: string,
  index: number,
  item: RetailSaleItem,
) {
  return {
    id: `${saleId}-item-${index}`,
    retailSaleId: saleId,
    sortIndex: index,
    productId: item.productId ?? null,
    productName: item.productName,
    characteristics: jsonOrNull(item.characteristics),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: item.lineTotal,
  };
}
