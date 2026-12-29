import {
  LineCharacteristic,
  Order,
  OrderItem,
  OrderItemPayload,
  OrderLineDraft,
  OrderStatus,
  PrintJob,
  PrintJobStatus,
  Product,
  ProductStockOverview,
  ProductType,
  ServiceType,
} from '../../core/models';
import { ListFilterOption } from '../../components/db-list-toolbar/db-list-toolbar.component';
import { ORDER_STATUS_LABELS, SERVICE_TYPE_LABELS } from '../constants/labels';
import { formatCurrencyArs } from './currency-ars.util';
import { labelsToSelectOptions } from './select-options';
import { productStockOverview } from './stock.helpers';
import { selectionRefs } from './product-variants.util';
import {
  isDesignPrintConfigured,
  resolveLinePrintUnitPrice,
} from './design-print.util';
import {
  isFdmQuoteConfigured,
  isImpresion3DLine,
  isResinQuoteConfigured,
  isResinQuoteLine,
} from './order-fdm-quote.util';
import {
  isEstampadoLine,
  isEstampadoQuoteConfigured,
} from './order-estampado-quote.util';
import {
  normalizeEstampadoPressCycles,
  normalizeEstampadoPrints,
  normalizeEstampadoSupplies,
} from './estampado.helpers';
import {
  isAreaService,
  isDesignService,
  isGraphicDesignService,
  isSupplyOrderLine,
  isThirdPartyService,
  normalizeServiceType,
} from './service-type.util';
import {
  normalizeFdmFilaments,
  storedFdmFilaments,
  totalFdmFilamentGrams,
} from './fdm.helpers';

export {
  isDesignService,
  isGraphicDesignService,
  isSupplyOrderLine,
  isThirdPartyService,
};

export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PENDIENTE,
  OrderStatus.EN_PROGRESO,
];

export const FINISHED_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.TERMINADO,
  OrderStatus.PARCIALMENTE_ENTREGADO,
  OrderStatus.ENTREGADO,
];

export const ORDER_DESCRIPTION_MAX_LENGTH = 1_000;

export function isActiveOrder(status: OrderStatus): boolean {
  return ACTIVE_ORDER_STATUSES.includes(status);
}

export function isFinishedOrder(status: OrderStatus): boolean {
  return FINISHED_ORDER_STATUSES.includes(status);
}

export function isClosedOrder(status: OrderStatus): boolean {
  return (
    status === OrderStatus.TERMINADO ||
    status === OrderStatus.PARCIALMENTE_ENTREGADO ||
    status === OrderStatus.ENTREGADO ||
    status === OrderStatus.CANCELADO
  );
}

import { calculateDiscountValue } from './discount.util';

export function calculateLinePriceTotal(
  line: Pick<
    OrderLineDraft | OrderItem,
    'serviceType' | 'quantity' | 'unitPrice' | 'designUnitPrice' | 'includesPrint'
  > &
    Partial<Pick<OrderLineDraft, 'printUnitPrice'>>,
): number {
  const quantity = Math.max(Math.trunc(Number(line.quantity) || 0), 0);
  if (quantity <= 0) return 0;

  if (isDesignService(line.serviceType)) {
    const designPrice =
      line.designUnitPrice != null
        ? Number(line.designUnitPrice) || 0
        : Number(line.unitPrice) || 0;

    if (line.includesPrint) {
      const printUnitPrice = resolveLinePrintUnitPrice(line);
      return designPrice + quantity * printUnitPrice;
    }

    return designPrice;
  }

  const unitPrice = Number(line.unitPrice) || 0;
  if (unitPrice < 0) return 0;
  return quantity * unitPrice;
}

export function calculateOrderSubtotal(
  items: OrderLineDraft[] | OrderItem[],
): number {
  return items.reduce(
    (sum, item) => sum + calculateLinePriceTotal(item),
    0,
  );
}

export function isLineBillable(line: OrderLineDraft): boolean {
  if (isThirdPartyService(line.serviceType) && (Number(line.unitCost) || 0) > 0) {
    return true;
  }
  return calculateLinePriceTotal(line) > 0;
}

export function calculateOrderDiscount(
  items: OrderLineDraft[] | OrderItem[],
  discountPercent = 0,
  discountAmount = 0,
): number {
  return calculateDiscountValue(
    calculateOrderSubtotal(items),
    discountPercent,
    discountAmount,
  );
}

export function serviceTypeFromProduct(product: Product): ServiceType {
  if (product.type === ProductType.ESTAMPADO) {
    return ServiceType.ESTAMPADO;
  }
  return ServiceType.IMPRESION_3D;
}

export function productMatchesServiceType(
  product: Product,
  serviceType: ServiceType,
): boolean {
  if (isDesignService(serviceType)) return false;
  if (serviceType === ServiceType.IMPRESION_3D) {
    return (
      product.type === ProductType.FDM ||
      product.type === ProductType.RESINA ||
      product.type === ProductType.COMBO
    );
  }
  return product.type === ProductType.ESTAMPADO;
}

export function orderLineStockHint(
  line: Pick<OrderLineDraft, 'serviceType' | 'productId' | 'quantity'>,
  product:
    | Pick<
        Product,
        | 'id'
        | 'type'
        | 'includesPieces'
        | 'components'
        | 'stock'
        | 'finishedStock'
        | 'stockOverview'
      >
    | undefined,
  catalog?: Product[],
  /** Reservas del propio pedido (al editar): no cuentan como ajenas, igual que en el backend. */
  ownReserved = 0,
): string | null {
  if (isDesignService(line.serviceType) || !line.productId || !product) {
    return null;
  }

  const requested = Math.max(Math.trunc(Number(line.quantity) || 0), 0);
  if (requested <= 0) return null;

  const own = Math.max(0, Math.trunc(Number(ownReserved) || 0));
  const base = lineStockOverview(product, catalog);
  const overview = {
    physical: base.physical,
    reserved: Math.max(0, base.reserved - own),
    available: Math.min(base.physical, base.available + own),
  };
  const available = overview.available;
  if (requested <= available) return null;

  if (available === 0) {
    return 'Sin stock disponible: se va a producir.';
  }

  const reservedNote = overview.reserved > 0 ? ' (resto reservado)' : '';
  return `Disponible ${available} de ${overview.physical}${reservedNote}: faltan ${requested - available} por producir.`;
}

function lineStockOverview(
  product: Parameters<typeof productStockOverview>[0],
  catalog?: Product[],
) {
  const withOverview = product as { stockOverview?: ProductStockOverview };
  if (withOverview.stockOverview) {
    return productStockOverview(product, withOverview.stockOverview);
  }
  return catalog?.length
    ? productStockOverview(product, undefined, catalog)
    : productStockOverview(product);
}

/** «N reservados» (por otros pedidos) para que se entienda la diferencia con el stock físico. */
export function orderLineReservedNote(
  line: Pick<OrderLineDraft, 'serviceType' | 'productId'>,
  product: Pick<Product, 'stockOverview'> | undefined,
  ownReserved = 0,
): string | null {
  if (isDesignService(line.serviceType) || !line.productId || !product) {
    return null;
  }
  const base = product.stockOverview;
  if (!base) return null;
  const own = Math.max(0, Math.trunc(Number(ownReserved) || 0));
  const reserved = Math.max(0, base.reserved - own);
  if (reserved <= 0) return null;
  const available = Math.min(base.physical, base.available + own);
  return `Stock ${base.physical} · ${reserved} reservados (disponible ${available})`;
}

export function deriveOrderServices(
  lines: Array<{ serviceType: ServiceType }>,
): ServiceType[] {
  return [
    ...new Set(
      lines
        .map((line) => line.serviceType)
        .filter((serviceType) => isAreaService(serviceType)),
    ),
  ];
}

export function buildOrderItems(
  lines: OrderLineDraft[],
  catalog: Product[],
  /**
   * Qué líneas entran. Por defecto las válidas (payload); el cálculo de
   * ganancia pasa `isLineBillable` para usar las mismas líneas que el total.
   */
  include: (line: OrderLineDraft) => boolean = isLineValid,
): OrderItemPayload[] {
  return lines
    .filter((line) => include(line))
    .map((line) => {
      if (isSupplyOrderLine(line.serviceType) || isThirdPartyService(line.serviceType)) {
        const supplyId = line.estampadoSupplies?.[0]?.supplyId;
        return {
          serviceType: line.serviceType,
          productName: (
            line.customName ||
            (isSupplyOrderLine(line.serviceType) ? 'Insumo' : '')
          ).trim(),
          quantity: line.quantity,
          unitPrice: Number(line.unitPrice) || 0,
          // Costo cargado a mano; sin cargar, igual al precio (insumo y servicio de un tercero, §16.3).
          unitCost:
            line.unitCost != null && Number.isFinite(Number(line.unitCost))
              ? Math.max(0, Number(line.unitCost))
              : Number(line.unitPrice) || 0,
          estampadoSupplies: isSupplyOrderLine(line.serviceType)
            ? normalizeEstampadoSupplies([
                {
                  id: line.estampadoSupplies?.[0]?.id || line.uiId || 'insumo',
                  supplyId: supplyId || '',
                  quantity: line.quantity,
                },
              ])
            : undefined,
          laborNote: isThirdPartyService(line.serviceType)
            ? line.laborNote?.trim() || undefined
            : undefined,
        };
      }

      if (isDesignService(line.serviceType)) {
        const deliverables = (line.deliverables ?? [])
          .map((entry) => entry.trim())
          .filter(Boolean);
        // El form edita el precio de lista (se carga desde listUnitPrice al
        // abrir); el backend aplica el mayorista. No usar listUnitPrice acá:
        // pisaría lo que el usuario cambió.
        const designList = Number(line.designUnitPrice ?? line.unitPrice) || 0;
        return {
          serviceType: line.serviceType,
          productName: (line.customName ?? '').trim(),
          quantity: line.quantity,
          unitPrice: line.includesPrint
            ? resolveLinePrintUnitPrice(line)
            : designList,
          unitPriceManual: line.unitPriceManual || undefined,
          unitCost:
            line.unitCost != null && Number.isFinite(Number(line.unitCost))
              ? Number(line.unitCost)
              : undefined,
          includesPrint: line.includesPrint || undefined,
          printPaperType: line.includesPrint ? line.printPaperType : undefined,
          printWidthCm: line.includesPrint ? line.printWidthCm : undefined,
          printLengthCm: line.includesPrint ? line.printLengthCm : undefined,
          printImpresoId: line.includesPrint ? line.printImpresoId : undefined,
          designUnitPrice: line.designUnitPrice ?? line.unitPrice,
          budgetedHours: line.budgetedHours,
          chargeMode: line.chargeMode,
          workKind: line.workKind?.trim() || undefined,
          deliverables: deliverables.length ? deliverables : undefined,
          includesRevisions: line.includesRevisions || undefined,
          needsClientProduct: line.needsClientProduct || undefined,
          linkPrint: line.linkPrint || undefined,
        };
      }

      const product = catalog.find((p) => p.id === line.productId);
      const isCustomFdm =
        isImpresion3DLine(line.serviceType) && !line.productId?.trim();
      const isCustomEstampado =
        isEstampadoLine(line.serviceType) && !line.productId?.trim();

      const isResinManual =
        isCustomFdm && isResinQuoteLine(line, product);
      const filaments =
        isImpresion3DLine(line.serviceType) && !isResinManual
          ? storedFdmFilaments(line.filaments ?? [])
          : [];
      const grams = isImpresion3DLine(line.serviceType)
        ? filaments.length
          ? totalFdmFilamentGrams(filaments)
          : line.grams
        : undefined;
      const filamentType =
        isImpresion3DLine(line.serviceType) && !isResinManual
          ? filaments.find((row) => row.filamentType)?.filamentType ??
            line.filamentType
          : undefined;
      const laborNote = isImpresion3DLine(line.serviceType)
        ? line.laborNote?.trim() || undefined
        : undefined;

      // unitPrice del form ya es el precio de lista (ver la carga más abajo);
      // el backend aplica el mayorista.
      const listUnit = Number(line.unitPrice) || 0;

      return {
        serviceType: line.serviceType,
        productId: line.productId?.trim() || undefined,
        characteristics: line.productId?.trim()
          ? selectionRefs(line.characteristics)
          : undefined,
        productName:
          isCustomFdm || isCustomEstampado
            ? (line.customName ?? '').trim()
            : (product?.name ?? line.customName?.trim() ?? 'Producto'),
        quantity: line.quantity,
        unitPrice: listUnit,
        unitPriceManual: line.unitPriceManual || undefined,
        unitCost:
          line.unitCost != null && Number.isFinite(Number(line.unitCost))
            ? Number(line.unitCost)
            : undefined,
        printTimeHours: isImpresion3DLine(line.serviceType)
          ? line.printTimeHours
          : undefined,
        grams,
        filamentType,
        printProcess: isImpresion3DLine(line.serviceType)
          ? isResinManual
            ? 'resina'
            : line.printProcess === 'fdm' || filaments.length || filamentType
              ? 'fdm'
              : line.printProcess
          : undefined,
        resinType: isResinManual ? line.resinType : undefined,
        washMinutes: isResinQuoteLine(line, product)
          ? Number(line.washMinutes) || 0
          : undefined,
        cureMinutes: isResinQuoteLine(line, product)
          ? Number(line.cureMinutes) || 0
          : undefined,
        filaments: filaments.length ? filaments : undefined,
        workTimeHours: isImpresion3DLine(line.serviceType)
          ? line.workTimeHours
          : undefined,
        laborNote,
        estampadoPrints: isEstampadoLine(line.serviceType)
          ? line.estampadoPrints
          : undefined,
        estampadoPressCycles: isEstampadoLine(line.serviceType)
          ? line.estampadoPressCycles
          : undefined,
        estampadoSupplies:
          isEstampadoLine(line.serviceType) || isImpresion3DLine(line.serviceType)
            ? line.estampadoSupplies
            : undefined,
        packagingSupplies:
          isEstampadoLine(line.serviceType) || isImpresion3DLine(line.serviceType)
            ? normalizeEstampadoSupplies(line.packagingSupplies)
            : undefined,
      };
    });
}

/** Cantidad de línea: entero ≥ 1. */
export function isValidLineQuantity(quantity: unknown): boolean {
  const qty = Number(quantity);
  return Number.isInteger(qty) && qty >= 1;
}

export function lineQuantityError(quantity: unknown): string {
  if (quantity === '' || quantity == null) {
    return 'La cantidad debe ser un entero mayor o igual a 1';
  }
  const qty = Number(quantity);
  if (!Number.isFinite(qty)) {
    return 'La cantidad debe ser un entero mayor o igual a 1';
  }
  if (!Number.isInteger(qty)) {
    return 'La cantidad debe ser un número entero (sin decimales)';
  }
  if (qty < 1) {
    return 'La cantidad debe ser un entero mayor o igual a 1';
  }
  return '';
}

function lineEffectiveUnitPrice(line: OrderLineDraft): number {
  if (isDesignService(line.serviceType)) {
    return Number(line.designUnitPrice ?? line.unitPrice) || 0;
  }
  return Number(line.unitPrice) || 0;
}

export function lineUnitPriceError(line: OrderLineDraft): string {
  const price = lineEffectiveUnitPrice(line);
  if (price < 0) {
    return 'El precio unitario no puede ser negativo';
  }
  // Servicio de un tercero: precio 0 es válido (no se cobra, pero hubo gasto).
  if (isThirdPartyService(line.serviceType)) return '';
  if (!(price > 0) && calculateLinePriceTotal(line) <= 0) {
    return 'Indicá un precio unitario mayor a 0';
  }
  return '';
}

export function lineConceptError(line: OrderLineDraft): string {
  if (line.productId?.trim()) return '';
  if (isThirdPartyService(line.serviceType)) {
    if (isLineBlank(line)) return '';
    return line.customName?.trim() ? '' : 'Indicá el nombre del servicio';
  }
  if (isSupplyOrderLine(line.serviceType)) {
    if (isLineBlank(line)) return '';
    return line.estampadoSupplies?.[0]?.supplyId ? '' : 'Elegí un insumo';
  }
  if (isDesignService(line.serviceType)) {
    return line.customName?.trim() ? '' : 'Indicá un concepto';
  }
  if (isImpresion3DLine(line.serviceType) || isEstampadoLine(line.serviceType)) {
    // Línea manual de Impresión 3D o Estampado: el concepto es obligatorio.
    if (line.customName?.trim()) return '';
    if (isLineBlank(line)) return '';
    return 'Indicá un concepto';
  }
  return '';
}

/** Primer mensaje de validación de la línea (cantidad, precio, concepto). */
export function lineValidationMessage(line: OrderLineDraft): string {
  return (
    lineQuantityError(line.quantity) ||
    lineUnitPriceError(line) ||
    lineConceptError(line) ||
    ''
  );
}

/**
 * Línea vacía por defecto (se puede ignorar al guardar si hay otras válidas).
 * Cualquier cantidad inválida o precio distinto de 0 la marca como relevante.
 */
export function isLineBlank(line: OrderLineDraft): boolean {
  if (!isValidLineQuantity(line.quantity) || Number(line.quantity) !== 1) {
    return false;
  }
  if (lineEffectiveUnitPrice(line) !== 0) return false;
  if ((Number(line.unitCost) || 0) !== 0) return false;
  if (line.productId?.trim()) return false;
  if (line.customName?.trim()) return false;
  if ((Number(line.budgetedHours) || 0) > 0) return false;
  if ((Number(line.printTimeHours) || 0) > 0) return false;
  if ((Number(line.grams) || 0) > 0) return false;
  if ((Number(line.workTimeHours) || 0) > 0) return false;
  if (line.laborNote?.trim()) return false;
  if (line.workKind?.trim()) return false;
  if (line.deliverables?.length) return false;
  if (line.includesPrint) return false;
  if (line.includesRevisions) return false;
  if (line.needsClientProduct) return false;
  if (line.linkPrint) return false;
  if (line.filaments?.some((f) => (Number(f.grams) || 0) > 0)) {
    return false;
  }
  if (
    line.estampadoPrints?.some(
      (p) =>
        (Number(p.widthCm) || 0) > 0 ||
        (Number(p.lengthCm) || 0) > 0 ||
        (Number(p.heightCm) || 0) > 0 ||
        (Number(p.quantity) || 0) > 1 ||
        !!p.impresoId,
    )
  ) {
    return false;
  }
  if (
    line.estampadoPressCycles?.some(
      (c) =>
        (Number(c.pressMinutes) || 0) > 0 || (Number(c.bajadas) || 0) > 0,
    )
  ) {
    return false;
  }
  if (
    line.estampadoSupplies?.some(
      (s) => !!s.supplyId || (Number(s.quantity) || 0) > 0,
    )
  ) {
    return false;
  }
  if (line.packagingSupplies?.some((s) => !!s.supplyId)) {
    return false;
  }
  return true;
}

export function isLineValid(line: OrderLineDraft): boolean {
  if (!isValidLineQuantity(line.quantity)) return false;

  const price = lineEffectiveUnitPrice(line);
  if (price < 0) return false;

  if (isSupplyOrderLine(line.serviceType)) {
    return !!line.estampadoSupplies?.[0]?.supplyId && price > 0;
  }

  if (isThirdPartyService(line.serviceType)) {
    return !!line.customName?.trim();
  }

  if (isDesignService(line.serviceType)) {
    if (!line.customName?.trim()) return false;
    if (line.includesPrint && !isDesignPrintConfigured(line)) return false;
    return calculateLinePriceTotal(line) > 0;
  }

  if (!(price > 0)) return false;

  if (isImpresion3DLine(line.serviceType)) {
    if (line.productId?.trim()) return true;
    if (!line.customName?.trim()) return false;
    if (isResinQuoteLine(line, undefined)) {
      return isResinQuoteConfigured(line);
    }
    return isFdmQuoteConfigured(line);
  }

  if (isEstampadoLine(line.serviceType)) {
    if (line.productId?.trim()) return true;
    return !!line.customName?.trim() && isEstampadoQuoteConfigured(line);
  }

  return !!line.productId?.trim();
}

/**
 * Motivos legibles por línea inválida, alineados con `isLineValid`
 * y con los mensajes de error de línea.
 */
export function lineMissingReasons(
  line: OrderLineDraft,
  lineNumber: number,
  product?: Product,
): string[] {
  const reasons: string[] = [];
  const n = lineNumber;

  if (lineQuantityError(line.quantity)) {
    reasons.push(`cantidad de la línea ${n}`);
  }

  const conceptErr = lineConceptError(line);
  if (
    conceptErr &&
    !isSupplyOrderLine(line.serviceType) &&
    !isThirdPartyService(line.serviceType)
  ) {
    reasons.push(`concepto de la línea ${n}`);
  }

  if (lineUnitPriceError(line)) {
    reasons.push(`precio de la línea ${n}`);
  }

  if (isSupplyOrderLine(line.serviceType)) {
    if (!line.estampadoSupplies?.[0]?.supplyId) {
      reasons.push(`insumo de la línea ${n}`);
    }
  } else if (isThirdPartyService(line.serviceType)) {
    if (!line.customName?.trim()) {
      reasons.push(`nombre de la línea ${n}`);
    }
  } else if (isDesignService(line.serviceType)) {
    if (line.includesPrint && !isDesignPrintConfigured(line)) {
      reasons.push(`impresión de la línea ${n}`);
    }
  } else if (isImpresion3DLine(line.serviceType) && !line.productId?.trim()) {
    const resin = isResinQuoteLine(line, product);
    const configured = resin
      ? isResinQuoteConfigured(line)
      : isFdmQuoteConfigured(line);
    if (!configured) {
      reasons.push(`gramos de la línea ${n}`);
    }
  } else if (isEstampadoLine(line.serviceType) && !line.productId?.trim()) {
    if (!isEstampadoQuoteConfigured(line)) {
      reasons.push(`composición de la línea ${n}`);
    }
  } else if (
    !isDesignService(line.serviceType) &&
    !isImpresion3DLine(line.serviceType) &&
    !isEstampadoLine(line.serviceType) &&
    !line.productId?.trim()
  ) {
    reasons.push(`producto de la línea ${n}`);
  }

  if (!reasons.length) {
    reasons.push(`datos de la línea ${n}`);
  }
  return reasons;
}

export function orderLinesFromSaleCart(
  lines: Array<{
    productId: string;
    quantity: number;
    unitPrice: number;
    characteristics?: LineCharacteristic[];
  }>,
  products: Product[],
): OrderLineDraft[] {
  return lines.map((line) => {
    const product = products.find((item) => item.id === line.productId);
    return {
      serviceType: product
        ? serviceTypeFromProduct(product)
        : ServiceType.IMPRESION_3D,
      productId: line.productId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      characteristics: line.characteristics,
    };
  });
}

export function lineFromOrderItem(item: OrderItem): OrderLineDraft {
  const serviceType =
    normalizeServiceType(item.serviceType) ?? item.serviceType;

  if (isSupplyOrderLine(serviceType) || isThirdPartyService(serviceType)) {
    return {
      serviceType,
      customName: item.productName,
      quantity: item.quantity,
      unitPrice: item.listUnitPrice ?? item.unitPrice,
      unitCost: isSupplyOrderLine(serviceType)
        ? (item.unitCost ?? item.unitPrice)
        : Math.max(0, Number(item.unitCost) || 0),
      laborNote: isThirdPartyService(serviceType) ? item.laborNote : undefined,
      estampadoSupplies: isSupplyOrderLine(serviceType)
        ? normalizeEstampadoSupplies(item.estampadoSupplies)
        : undefined,
      unitPriceManual: item.unitPriceManual || undefined,
    };
  }

  if (isDesignService(serviceType)) {
    const designUnitPrice = item.designUnitPrice ?? item.unitPrice;
    const printUnitPrice = item.includesPrint
      ? resolveLinePrintUnitPrice(item)
      : undefined;
    const deliverables = (item.deliverables ?? [])
      .map((entry) => entry.trim())
      .filter(Boolean);

    const listUnitPrice =
      item.listUnitPrice != null && Number.isFinite(Number(item.listUnitPrice))
        ? Number(item.listUnitPrice)
        : undefined;
    const designList = listUnitPrice ?? designUnitPrice;

    return {
      serviceType,
      customName: item.productName,
      quantity: item.quantity,
      // En el form se edita el precio de lista; listUnitPrice ?? unitPrice.
      unitPrice: item.includesPrint
        ? (printUnitPrice ?? item.unitPrice)
        : designList,
      listUnitPrice,
      designUnitPrice: designList,
      unitPriceManual: item.unitPriceManual || undefined,
      includesPrint: item.includesPrint,
      printPaperType: item.printPaperType,
      printWidthCm: item.printWidthCm,
      printLengthCm: item.printLengthCm,
      printImpresoId: item.printImpresoId,
      printUnitPrice,
      budgetedHours: item.budgetedHours,
      chargeMode: item.chargeMode,
      workKind: item.workKind,
      deliverables: deliverables.length ? deliverables : undefined,
      includesRevisions: item.includesRevisions || undefined,
      needsClientProduct: item.needsClientProduct || undefined,
      linkPrint: item.linkPrint || undefined,
      unitCost:
        item.unitCost != null && Number.isFinite(Number(item.unitCost))
          ? Number(item.unitCost)
          : undefined,
    };
  }

  const listUnitPrice =
    item.listUnitPrice != null && Number.isFinite(Number(item.listUnitPrice))
      ? Number(item.listUnitPrice)
      : undefined;

  const printProcess =
    item.printProcess === 'fdm' || item.printProcess === 'resina'
      ? item.printProcess
      : item.resinType
        ? 'resina'
        : undefined;
  const isResinManual =
    isImpresion3DLine(item.serviceType) &&
    !item.productId &&
    (printProcess === 'resina' || !!item.resinType);

  const filaments =
    isImpresion3DLine(item.serviceType) && !isResinManual
      ? normalizeFdmFilaments(item.filaments, {
          grams: item.grams,
          filamentType: item.filamentType,
        })
      : undefined;

  const estampadoPrints = isEstampadoLine(item.serviceType)
    ? normalizeEstampadoPrints(item.estampadoPrints)
    : undefined;
  const estampadoPressCycles = isEstampadoLine(item.serviceType)
    ? normalizeEstampadoPressCycles(item.estampadoPressCycles)
    : undefined;
  const estampadoSupplies =
    isEstampadoLine(item.serviceType) || isImpresion3DLine(item.serviceType)
      ? normalizeEstampadoSupplies(item.estampadoSupplies)
      : undefined;

  const packagingSupplies =
    isEstampadoLine(item.serviceType) || isImpresion3DLine(item.serviceType)
      ? normalizeEstampadoSupplies(item.packagingSupplies)
      : undefined;

  return {
    serviceType: item.serviceType,
    productId: item.productId,
    characteristics: item.characteristics?.map((entry) => ({ ...entry })),
    // Lo guardado sin elección se conserva así (§31).
    characteristicsOptional: !item.characteristics?.length || undefined,
    // Q2: con producto de catálogo también hay que mostrar el Concepto
    // (antes solo se hidrataba en presupuesto manual).
    customName:
      isImpresion3DLine(item.serviceType) || isEstampadoLine(item.serviceType)
        ? item.productName
        : undefined,
    quantity: item.quantity,
    // Precio de lista para editar; si vino mayorista, preferir listUnitPrice.
    unitPrice: listUnitPrice ?? item.unitPrice,
    listUnitPrice,
    unitPriceManual: item.unitPriceManual || undefined,
    // Snapshot persistido; si falta, el sync al abrir lo completa.
    unitCost:
      item.unitCost != null && Number.isFinite(Number(item.unitCost))
        ? Number(item.unitCost)
        : undefined,
    printTimeHours: item.printTimeHours,
    grams: item.grams,
    filamentType: isResinManual ? undefined : item.filamentType,
    printProcess: isImpresion3DLine(item.serviceType)
      ? printProcess ?? (item.productId ? undefined : 'fdm')
      : undefined,
    resinType: isResinManual ? item.resinType : undefined,
    washMinutes: isImpresion3DLine(item.serviceType)
      ? item.washMinutes
      : undefined,
    cureMinutes: isImpresion3DLine(item.serviceType)
      ? item.cureMinutes
      : undefined,
    filaments: filaments?.length ? filaments : undefined,
    workTimeHours: isImpresion3DLine(item.serviceType)
      ? item.workTimeHours
      : undefined,
    laborNote: isImpresion3DLine(item.serviceType)
      ? item.laborNote
      : undefined,
    estampadoPrints: estampadoPrints?.length ? estampadoPrints : undefined,
    estampadoPressCycles: estampadoPressCycles?.length
      ? estampadoPressCycles
      : undefined,
    estampadoSupplies: estampadoSupplies?.length ? estampadoSupplies : undefined,
    packagingSupplies: packagingSupplies?.length ? packagingSupplies : undefined,
  };
}

export function createSupplyLine(): OrderLineDraft {
  return {
    serviceType: ServiceType.INSUMO,
    uiId: createLineUiId(),
    customName: '',
    quantity: 1,
    unitPrice: 0,
    unitCost: 0,
    estampadoSupplies: [],
  };
}

export function createThirdPartyLine(): OrderLineDraft {
  return {
    serviceType: ServiceType.SERVICIO_TERCERO,
    uiId: createLineUiId(),
    customName: '',
    quantity: 1,
    unitPrice: 0,
    unitCost: 0,
    laborNote: '',
  };
}

export function createEmptyLine(serviceType: ServiceType): OrderLineDraft {
  return {
    serviceType,
    uiId: createLineUiId(),
    productId: isDesignService(serviceType) ? undefined : '',
    customName: isDesignService(serviceType) ? '' : undefined,
    quantity: 1,
    unitCost: undefined,
    unitPrice: 0,
    printProcess: isImpresion3DLine(serviceType) ? 'fdm' : undefined,
  };
}

export function ensureLineUiId(line: OrderLineDraft): string {
  if (!line.uiId) {
    line.uiId = createLineUiId();
  }
  return line.uiId;
}

function createLineUiId(): string {
  return `line-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export type OrderStatusFilter = OrderStatus | 'all' | 'abiertos';
export type OrderServiceFilter = ServiceType | 'all';

export function orderStatusFilters(): ListFilterOption<OrderStatusFilter>[] {
  return [
    { value: 'abiertos', label: 'Abiertos' },
    { value: 'all', label: 'Todos' },
    ...labelsToSelectOptions(ORDER_STATUS_LABELS),
  ];
}

export function orderServiceFilters(): ListFilterOption<OrderServiceFilter>[] {
  return [
    { value: 'all', label: 'Todos' },
    ...labelsToSelectOptions(SERVICE_TYPE_LABELS),
  ];
}

export function serviceTypeOptions(): { value: ServiceType; label: string }[] {
  return labelsToSelectOptions(SERVICE_TYPE_LABELS);
}

export const DUE_DATE_AFTER_TODAY_MESSAGE =
  'La fecha de entrega tiene que ser posterior a hoy';

/** El botón dice cancelar: no borra el pedido (§13.6) y avisa si hay plata (§20). */
/** Tarea que todavía cuenta para el pedido: ni terminada, ni cancelada, ni archivada. */
export function isOpenTask(task: Pick<PrintJob, 'status' | 'archived'>): boolean {
  return (
    !task.archived &&
    task.status !== PrintJobStatus.TERMINADO &&
    task.status !== PrintJobStatus.CANCELADO
  );
}

export function deliverAllConfirmMessage(
  order: Order,
  hasOpenTasks: boolean,
): string {
  const message = hasOpenTasks
    ? 'Se marcará todo como entregado, aunque haya tareas de producción sin terminar. Esas tareas se archivan.'
    : 'Se marcará todo como entregado.';
  const balance = orderBalanceAmount(order);
  return balance > 0
    ? `${message} Queda un saldo de ${formatCurrencyArs(balance)} sin cobrar: se anota como deuda del cliente.`
    : message;
}

export function cancelOrderConfirmMessage(order: {
  id: string;
  status: OrderStatus;
  payments?: Array<{ amount: number; voidedAt?: string }>;
}): string {
  const delivered =
    order.status === OrderStatus.ENTREGADO ||
    order.status === OrderStatus.PARCIALMENTE_ENTREGADO;
  const hasPayments = (order.payments ?? []).some(
    (payment) => !payment.voidedAt && Number(payment.amount) > 0,
  );
  if (delivered) {
    return `El pedido ${order.id} ya está entregado. Cancelarlo lo saca de Ventas. El dinero cobrado no se devuelve solo: hay que resolverlo en Billetera. ¿Cancelar igual?`;
  }
  if (hasPayments) {
    return `El pedido ${order.id} tiene pagos o seña. La cancelación no devuelve el dinero sola: hay que resolverlo en Billetera. ¿Cancelar igual?`;
  }
  return `¿Cancelar el pedido ${order.id}? No se borra: queda como cancelado.`;
}

export function defaultDueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return localCalendarDay(date);
}

export function minimumDueDate(reference = new Date()): string {
  const date = new Date(reference);
  date.setDate(date.getDate() + 1);
  return localCalendarDay(date);
}

export function isDueDateAfterToday(
  value: string,
  reference = new Date(),
): boolean {
  const day = value.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return day > localCalendarDay(reference);
}

function localCalendarDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function toDateInputValue(isoDate: string): string {
  const day = isoDate.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return day;
  return localCalendarDay(parsed);
}

export function toOrderDueDate(dateValue: string): string {
  return new Date(`${dateValue}T18:00:00.000Z`).toISOString();
}

/** Regla única de atraso: entregado y cancelado nunca atrasan. */
export function orderIsOverdue(
  dueDate: string,
  status: OrderStatus,
  reference = new Date(),
): boolean {
  if (status === OrderStatus.ENTREGADO || status === OrderStatus.CANCELADO) {
    return false;
  }
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return false;
  const today = new Date(reference);
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  return due < today;
}

export function orderPaidAmount(order: Pick<Order, 'payments'>): number {
  return (order.payments ?? [])
    .filter((payment) => !payment.voidedAt)
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
}

/** Saldo pendiente: total − pagos. */
export function orderBalanceAmount(
  order: Pick<Order, 'total' | 'payments'>,
): number {
  return Math.max(
    0,
    Math.round((Number(order.total) - orderPaidAmount(order)) * 100) / 100,
  );
}

export function orderDepositAmount(order: Pick<Order, 'payments'>): number {
  return (order.payments ?? [])
    .filter((payment) => payment.deposit && !payment.voidedAt)
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
}

/** Hay saldo para cobrar: un pedido cancelado nunca lo tiene. */
export function orderHasPendingBalance(
  order: Pick<Order, 'total' | 'payments' | 'status'>,
): boolean {
  return order.status !== OrderStatus.CANCELADO && orderBalanceAmount(order) > 0;
}

/** «1 tarea» / «3 tareas» (0 y >1 usan plural). */
export function pluralize(
  count: number,
  singular: string,
  plural: string,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Días de atraso (0 si no está atrasado). */
export function orderOverdueDays(
  dueDate: string,
  status: OrderStatus,
  reference = new Date(),
): number {
  if (!orderIsOverdue(dueDate, status, reference)) return 0;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return 0;
  const today = new Date(reference);
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  return Math.max(1, Math.round((today.getTime() - due.getTime()) / 86_400_000));
}

/** «Entrega dom 8/11» o «Vencía 30/10» si está atrasado. Usa YYYY-MM-DD sin zona. */
export function formatOrderMobileDeliveryLabel(
  dueDate: string,
  overdue: boolean,
): string {
  const raw = dueDate.slice(0, 10);
  const date = new Date(`${raw}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const dm = `${day}/${month}`;
  if (overdue) return `Vencía ${dm}`;
  const weekday = date
    .toLocaleDateString('es-AR', { weekday: 'short' })
    .replace(/\./g, '')
    .trim()
    .toLowerCase();
  return `Entrega ${weekday} ${dm}`;
}

export type OrderMobileChip =
  | 'abiertos'
  | 'atrasados'
  | 'para_entregar'
  | 'con_saldo'
  | 'todos';

export type OrderDeliveryWindowFilter = 'hoy' | 'semana' | 'atrasados';

export interface OrderMobileSheetFilters {
  statuses: OrderStatus[];
  services: ServiceType[];
  delivery: OrderDeliveryWindowFilter | null;
  balanceOnly: boolean;
}

export function emptyOrderMobileSheetFilters(): OrderMobileSheetFilters {
  return {
    statuses: [],
    services: [],
    delivery: null,
    balanceOnly: false,
  };
}

export function countOrderMobileSheetFilters(
  filters: OrderMobileSheetFilters,
): number {
  return (
    filters.statuses.length +
    filters.services.length +
    (filters.delivery ? 1 : 0) +
    (filters.balanceOnly ? 1 : 0)
  );
}

export function matchesOrderMobileChip(
  order: Order,
  chip: OrderMobileChip,
  reference = new Date(),
): boolean {
  switch (chip) {
    case 'abiertos':
      return !isClosedOrder(order.status);
    case 'atrasados':
      return orderIsOverdue(order.dueDate, order.status, reference);
    case 'para_entregar':
      // Terminado = listo para entregar (aún no entregado).
      return order.status === OrderStatus.TERMINADO;
    case 'con_saldo':
      return orderHasPendingBalance(order);
    case 'todos':
      return true;
  }
}

export function matchesOrderDeliveryWindow(
  dueDate: string,
  status: OrderStatus,
  window: OrderDeliveryWindowFilter,
  reference = new Date(),
): boolean {
  if (window === 'atrasados') {
    return orderIsOverdue(dueDate, status, reference);
  }
  const dueDay = toDateInputValue(dueDate);
  const today = localCalendarDay(reference);
  if (window === 'hoy') return dueDay === today;

  const start = startOfLocalWeekMonday(reference);
  const end = endOfLocalWeekSunday(reference);
  return dueDay >= localCalendarDay(start) && dueDay <= localCalendarDay(end);
}

export function matchesOrderMobileSheetFilters(
  order: Order,
  filters: OrderMobileSheetFilters,
  reference = new Date(),
): boolean {
  if (
    filters.statuses.length &&
    !filters.statuses.includes(order.status)
  ) {
    return false;
  }
  if (
    filters.services.length &&
    !filters.services.some((service) => order.services.includes(service))
  ) {
    return false;
  }
  if (
    filters.delivery &&
    !matchesOrderDeliveryWindow(
      order.dueDate,
      order.status,
      filters.delivery,
      reference,
    )
  ) {
    return false;
  }
  if (filters.balanceOnly && !orderHasPendingBalance(order)) {
    return false;
  }
  return true;
}

function startOfLocalWeekMonday(reference: Date): Date {
  const date = new Date(reference);
  date.setHours(0, 0, 0, 0);
  const day = date.getDay(); // 0=dom … 6=sáb
  const offset = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + offset);
  return date;
}

function endOfLocalWeekSunday(reference: Date): Date {
  const start = startOfLocalWeekMonday(reference);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return end;
}

/** Campos que el backend calcula y no acepta en el payload de ítems. */
const ORDER_ITEM_READ_ONLY_KEYS = [
  'itemKind',
  'fromStock',
  'toProduce',
  'reserved',
  'produced',
  'delivered',
  'pending',
  'reservedQuantity',
  'productionRequiredQuantity',
  'producedQuantity',
  'deliveredQuantity',
  'deliveredFromProductionQuantity',
  'printUnitCost',
  'printUnitPrice',
] as const;

/**
 * Ítems guardados (pedido o presupuesto) → payload para PATCH. Saca los campos
 * calculados; una línea con mayorista y sin precio manual se manda con su
 * precio de lista, porque el backend vuelve a aplicar el mayorista (igual que
 * el formulario). Las líneas con precio manual se mandan tal cual.
 */
export function orderItemsToPayload(
  items: ReadonlyArray<OrderItemPayload>,
): OrderItemPayload[] {
  return items.map((item) => {
    const payload = { ...item } as Record<string, unknown>;
    for (const key of ORDER_ITEM_READ_ONLY_KEYS) delete payload[key];
    if (item.unitPriceManual) {
      delete payload['listUnitPrice'];
    } else if (
      !isDesignService(item.serviceType) &&
      item.listUnitPrice != null &&
      Number(item.listUnitPrice) > 0
    ) {
      payload['unitPrice'] = Number(item.listUnitPrice);
      delete payload['listUnitPrice'];
    }
    return payload as unknown as OrderItemPayload;
  });
}
