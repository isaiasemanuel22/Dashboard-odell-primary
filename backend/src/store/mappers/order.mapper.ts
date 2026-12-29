import { Prisma } from '@prisma/client';
import { OrderStatus, PriceType, SalesChannel } from '../../common/enums';
import {
  FdmFilamentLine,
  Order,
  OrderActivityEntry,
  OrderItem,
  OrderPayment,
} from '../../common/interfaces';
import { ensureOrderStatusHistory } from '../../orders/order-status-history.util';
import { fromJson, jsonOrNull, toInputJson } from '../../prisma/json.util';
import { normalizeProductAttachments } from '../../products/product-attachment.util';
import { normalizeServiceType } from '../../common/service-type.util';
import { normalizeFdmFilaments } from '../../products/fdm-product.util';
import { persistedFdmLine } from '../brand-link.util';
import {
  invoiceFromColumns,
  invoiceToColumns,
} from '../../settings/integrations.util';

function normalizeActivityHistory(
  value: Prisma.JsonValue | null | undefined,
): OrderActivityEntry[] {
  const parsed = fromJson<OrderActivityEntry[] | null>(value ?? []);
  return Array.isArray(parsed) ? parsed : [];
}

function normalizePayments(
  value: Prisma.JsonValue | null | undefined,
): OrderPayment[] {
  const parsed = fromJson<OrderPayment[] | null>(value ?? []);
  return Array.isArray(parsed) ? parsed : [];
}

function normalizeOrderStatus(status: string): OrderStatus {
  if (status === 'en_produccion') return OrderStatus.EN_PROGRESO;
  if (status === 'completado') return OrderStatus.TERMINADO;
  return status as OrderStatus;
}

function normalizePriceType(value?: string | null): PriceType {
  return value === PriceType.MAYORISTA ? PriceType.MAYORISTA : PriceType.LISTA;
}

function normalizeSalesChannel(
  value?: string | null,
): SalesChannel | undefined {
  if (!value) return undefined;
  return Object.values(SalesChannel).includes(value as SalesChannel)
    ? (value as SalesChannel)
    : undefined;
}

export function mapOrderItemFromDb(item: {
  serviceType: string;
  productId: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  listUnitPrice?: number | null;
  unitPriceManual?: boolean;
  unitCost?: number | null;
  includesPrint?: boolean;
  printPaperType?: string | null;
  printWidthCm?: number | null;
  printLengthCm?: number | null;
  printImpresoId?: string | null;
  designUnitPrice?: number | null;
  printTimeHours?: number | null;
  grams?: number | null;
  filamentType?: string | null;
  printProcess?: string | null;
  resinType?: string | null;
  washMinutes?: number | null;
  cureMinutes?: number | null;
  workTimeHours?: number | null;
  laborNote?: string | null;
  fdmFilaments?: Prisma.JsonValue;
  budgetedHours?: number | null;
  chargeMode?: string | null;
  workKind?: string | null;
  deliverables?: Prisma.JsonValue;
  includesRevisions?: boolean;
  needsClientProduct?: boolean;
  linkPrint?: boolean;
  estampadoPrints?: Prisma.JsonValue;
  estampadoPressCycles?: Prisma.JsonValue;
  estampadoSupplies?: Prisma.JsonValue;
  packagingSupplies?: Prisma.JsonValue;
  deliveredQuantity?: number;
  reservedQuantity?: number;
  productionRequiredQuantity?: number;
  producedQuantity?: number;
  deliveredFromProductionQuantity?: number;
  characteristics?: Prisma.JsonValue;
}): OrderItem {
  const filaments = normalizeFdmFilaments(
    fromJson<FdmFilamentLine[]>(item.fdmFilaments ?? []),
    {
      grams: item.grams ?? undefined,
      filamentType: item.filamentType as OrderItem['filamentType'],
    },
  );
  const deliverables = fromJson<string[]>(item.deliverables ?? []);
  const chargeMode =
    item.chargeMode === 'hours' || item.chargeMode === 'fixed'
      ? item.chargeMode
      : undefined;

  return {
    serviceType:
      normalizeServiceType(item.serviceType) ??
      (item.serviceType as OrderItem['serviceType']),
    productId: item.productId ?? undefined,
    productName: item.productName,
    ...(Array.isArray(item.characteristics) && item.characteristics.length
      ? {
          characteristics: fromJson<OrderItem['characteristics']>(
            item.characteristics,
          ),
        }
      : {}),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    listUnitPrice:
      item.listUnitPrice != null && Number.isFinite(Number(item.listUnitPrice))
        ? Number(item.listUnitPrice)
        : undefined,
    unitPriceManual: item.unitPriceManual || undefined,
    unitCost:
      item.unitCost != null && Number.isFinite(Number(item.unitCost))
        ? Number(item.unitCost)
        : undefined,
    includesPrint: item.includesPrint ?? undefined,
    printPaperType:
      (item.printPaperType as OrderItem['printPaperType']) ?? undefined,
    printWidthCm: item.printWidthCm ?? undefined,
    printLengthCm: item.printLengthCm ?? undefined,
    printImpresoId: item.printImpresoId ?? undefined,
    designUnitPrice: item.designUnitPrice ?? undefined,
    printTimeHours: item.printTimeHours ?? undefined,
    grams: item.grams ?? undefined,
    filamentType: (item.filamentType as OrderItem['filamentType']) ?? undefined,
    printProcess:
      item.printProcess === 'fdm' || item.printProcess === 'resina'
        ? item.printProcess
        : undefined,
    resinType: (item.resinType as OrderItem['resinType']) ?? undefined,
    washMinutes: item.washMinutes ?? undefined,
    cureMinutes: item.cureMinutes ?? undefined,
    filaments: filaments.length ? filaments : undefined,
    workTimeHours: item.workTimeHours ?? undefined,
    laborNote: item.laborNote?.trim() || undefined,
    budgetedHours: item.budgetedHours ?? undefined,
    chargeMode,
    workKind: item.workKind?.trim() || undefined,
    deliverables: deliverables.length ? deliverables : undefined,
    includesRevisions: item.includesRevisions || undefined,
    needsClientProduct: item.needsClientProduct || undefined,
    linkPrint: item.linkPrint || undefined,
    estampadoPrints: fromJson<OrderItem['estampadoPrints']>(
      item.estampadoPrints ?? [],
    ),
    estampadoPressCycles: fromJson<OrderItem['estampadoPressCycles']>(
      item.estampadoPressCycles ?? [],
    ),
    estampadoSupplies: fromJson<OrderItem['estampadoSupplies']>(
      item.estampadoSupplies ?? [],
    ),
    packagingSupplies: fromJson<OrderItem['packagingSupplies']>(
      item.packagingSupplies ?? [],
    ),
    deliveredQuantity: item.deliveredQuantity ?? 0,
    reservedQuantity: item.reservedQuantity ?? 0,
    productionRequiredQuantity: item.productionRequiredQuantity ?? 0,
    producedQuantity: item.producedQuantity ?? 0,
    deliveredFromProductionQuantity: item.deliveredFromProductionQuantity ?? 0,
  };
}

export function mapOrderFromDb(row: {
  id: string;
  customerId: string | null;
  customerName: string;
  services: Prisma.JsonValue;
  status: string;
  total: number;
  priceType?: string | null;
  wholesaleApplied?: boolean | null;
  salesChannel?: string | null;
  responsibleUserId?: string | null;
  discountPercent?: number;
  discountAmount?: number;
  lossReason?: string | null;
  lossReasonNote?: string | null;
  description: string | null;
  attachments?: Prisma.JsonValue;
  notes: string | null;
  createdAt: Date;
  dueDate: Date;
  statusHistory: Prisma.JsonValue;
  priceHistory?: Prisma.JsonValue;
  deliveryHistory?: Prisma.JsonValue;
  payments?: Prisma.JsonValue | null;
  activityHistory?: Prisma.JsonValue | null;
  invoiceType?: string | null;
  invoiceNumber?: string | null;
  invoicedAt?: Date | null;
  createdByAgent?: boolean | null;
  items: Array<{
    serviceType: string;
    productId: string | null;
    productName: string;
    quantity: number;
    unitPrice: number;
    listUnitPrice?: number | null;
    printImpresoId?: string | null;
    designUnitPrice?: number | null;
    deliveredQuantity?: number;
    reservedQuantity?: number;
    productionRequiredQuantity?: number;
    producedQuantity?: number;
    deliveredFromProductionQuantity?: number;
  }>;
}): Order {
  const order: Order = {
    id: row.id,
    customerId: row.customerId,
    customerName: row.customerName,
    services: fromJson<Order['services']>(row.services),
    items: row.items.map((item) => mapOrderItemFromDb(item)),
    status: normalizeOrderStatus(row.status),
    total: row.total,
    priceType: normalizePriceType(row.priceType),
    wholesaleApplied: row.wholesaleApplied === true,
    salesChannel: normalizeSalesChannel(row.salesChannel),
    responsibleUserId: row.responsibleUserId?.trim() || undefined,
    discountPercent: row.discountPercent ?? 0,
    discountAmount: row.discountAmount ?? 0,
    lossReason: row.lossReason ?? undefined,
    lossReasonNote: row.lossReasonNote ?? undefined,
    description: row.description ?? undefined,
    attachments: normalizeProductAttachments(fromJson(row.attachments ?? [])),
    notes: row.notes ?? undefined,
    createdAt: row.createdAt.toISOString(),
    dueDate: row.dueDate.toISOString(),
    statusHistory: fromJson<Order['statusHistory']>(row.statusHistory) ?? [],
    priceHistory: fromJson<Order['priceHistory']>(row.priceHistory ?? []) ?? [],
    deliveryHistory:
      fromJson<Order['deliveryHistory']>(row.deliveryHistory ?? []) ?? [],
    payments: normalizePayments(row.payments),
    activityHistory: normalizeActivityHistory(row.activityHistory),
    invoice: invoiceFromColumns(row),
    createdByAgent: row.createdByAgent === true,
  };
  ensureOrderStatusHistory(order);
  return order;
}

function mapOrderScalarsToDb(order: Order) {
  return {
    customerId: order.customerId,
    customerName: order.customerName,
    services: toInputJson(order.services),
    status: order.status,
    total: order.total,
    priceType: normalizePriceType(order.priceType),
    wholesaleApplied: order.wholesaleApplied === true,
    salesChannel: order.salesChannel ?? null,
    responsibleUserId: order.responsibleUserId ?? null,
    discountPercent: order.discountPercent ?? 0,
    discountAmount: order.discountAmount ?? 0,
    lossReason: order.lossReason ?? null,
    lossReasonNote: order.lossReasonNote ?? null,
    description: order.description ?? null,
    attachments: toInputJson(order.attachments ?? []),
    notes: order.notes ?? null,
    createdAt: new Date(order.createdAt),
    dueDate: new Date(order.dueDate),
    statusHistory: toInputJson(order.statusHistory ?? []),
    priceHistory: toInputJson(order.priceHistory ?? []),
    deliveryHistory: toInputJson(order.deliveryHistory ?? []),
    payments: toInputJson(order.payments ?? []),
    activityHistory: toInputJson(order.activityHistory ?? []),
    ...invoiceToColumns(order.invoice),
    createdByAgent: order.createdByAgent === true,
  };
}

/** Usa campos escalares (unchecked) para evitar ambigüedad con relaciones en upsert. */
export function mapOrderToDbCreate(
  order: Order,
): Prisma.OrderUncheckedCreateInput {
  return {
    id: order.id,
    ...mapOrderScalarsToDb(order),
  };
}

export function mapOrderToDbUpdate(
  order: Order,
): Prisma.OrderUncheckedUpdateInput {
  return mapOrderScalarsToDb(order);
}

export function mapOrderItemToDb(
  orderId: string,
  index: number,
  item: OrderItem,
) {
  const filaments = normalizeFdmFilaments(item.filaments, {
    grams: item.grams,
    filamentType: item.filamentType,
  }).filter((line) => line.grams > 0);

  return {
    id: `${orderId}-item-${index}`,
    orderId,
    sortIndex: index,
    serviceType: item.serviceType,
    productId: item.productId ?? null,
    productName: item.productName,
    characteristics: jsonOrNull(item.characteristics),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    listUnitPrice:
      item.listUnitPrice != null && Number.isFinite(Number(item.listUnitPrice))
        ? Number(item.listUnitPrice)
        : null,
    unitPriceManual: item.unitPriceManual === true,
    unitCost:
      item.unitCost != null && Number.isFinite(Number(item.unitCost))
        ? Number(item.unitCost)
        : null,
    includesPrint: item.includesPrint ?? false,
    printPaperType: item.printPaperType ?? null,
    printWidthCm: item.printWidthCm ?? null,
    printLengthCm: item.printLengthCm ?? null,
    printImpresoId: item.printImpresoId ?? null,
    designUnitPrice: item.designUnitPrice ?? null,
    printTimeHours: item.printTimeHours ?? null,
    grams: item.grams ?? null,
    filamentType: item.filamentType ?? null,
    printProcess: item.printProcess ?? null,
    resinType: item.resinType ?? null,
    washMinutes: item.washMinutes ?? null,
    cureMinutes: item.cureMinutes ?? null,
    workTimeHours: item.workTimeHours ?? null,
    laborNote: item.laborNote?.trim() || null,
    fdmFilaments: toInputJson(filaments.map(persistedFdmLine)),
    budgetedHours: item.budgetedHours ?? null,
    chargeMode: item.chargeMode ?? null,
    workKind: item.workKind?.trim() || null,
    deliverables: toInputJson(item.deliverables ?? []),
    includesRevisions: item.includesRevisions ?? false,
    needsClientProduct: item.needsClientProduct ?? false,
    linkPrint: item.linkPrint ?? false,
    estampadoPrints: toInputJson(item.estampadoPrints ?? []),
    estampadoPressCycles: toInputJson(item.estampadoPressCycles ?? []),
    estampadoSupplies: toInputJson(item.estampadoSupplies ?? []),
    packagingSupplies: toInputJson(item.packagingSupplies ?? []),
    deliveredQuantity: item.deliveredQuantity ?? 0,
    reservedQuantity: item.reservedQuantity ?? 0,
    productionRequiredQuantity: item.productionRequiredQuantity ?? 0,
    producedQuantity: item.producedQuantity ?? 0,
    deliveredFromProductionQuantity: item.deliveredFromProductionQuantity ?? 0,
  };
}
