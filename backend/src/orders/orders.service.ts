import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sanitizeDocumentAttachments } from '../products/product-attachment.util';
import {
  CustomerType,
  OrderStatus,
  PaymentMethod,
  PriceType,
  PrintJobStatus,
  SalesChannel,
  ServiceType,
  TaskType,
  TreasuryAccount,
} from '../common/enums';
import {
  Customer,
  Order,
  OrderDeliveryLine,
  OrderItem,
  OrderOverview,
  Product,
} from '../common/interfaces';
import { CreateOrderDto, UpdateOrderDto } from '../common/dto';
import {
  assertInvoiceNumberFree,
  buildSaleInvoice,
} from '../settings/integrations.util';
import { appendActivity } from './order-activity.util';
import { isAreaService, isSupplyOrderLine } from '../common/service-type.util';
import { applyStockChange } from '../supplies/apply-stock-change.util';
import { packagingConsumptionOnDelivery } from './packaging-delivery.util';
import {
  calculateTotalWithDiscount,
  normalizeDiscountFields,
} from '../common/utils/discount.util';
import {
  outstandingCents,
  paidCents,
  toCents,
} from '../common/utils/money.util';
import { defaultAccountForMethod } from '../treasury/treasury-account.util';
import { calculateOrderItemsSubtotal } from './order-pricing.util';
import {
  DUE_DATE_AFTER_TODAY_MESSAGE,
  isDueDateAfterToday,
} from './due-date.util';
import {
  appendOrderPriceHistory,
  describeOrderDiscount,
} from './order-price-history.util';
import {
  listOrderPriceNotices,
  orderLineListPrice,
  rememberKeptLinePrice,
} from './order-price-notice.util';
import {
  detectLossSale,
  LossReasonFields,
  LossSaleResult,
  resolveLossReason,
} from '../common/utils/loss-sale.util';
import { filterOrders, OrderListFilters } from './order-filter.util';
import { normalizeIncomingOrderItems } from './order-items.normalizer';
import { appendOrderStatusHistory } from './order-status-history.util';
import { isDesignPrintConfigured } from './design-print.util';
import { applyWholesalePricing } from './wholesale-pricing.util';
import { OrderTasksService } from '../print-jobs/order-tasks.service';
import { PrintJobsService } from '../print-jobs/print-jobs.service';
import { CostCalculatorService } from '../settings/cost-calculator.service';
import { normalizeWholesaleDiscount } from '../settings/wholesale-discount.util';
import {
  CustomerRepository,
  OrderRepository,
  ProductRepository,
} from '../store/repositories';
import { StoreService } from '../store/store.service';
import {
  isCompleteSelection,
  lineDisplayName,
  moveStock,
  physicalStockFor,
  resolveSelection,
  selectionKey,
} from '../products/product-variants.util';
import {
  productReservations,
  variantContext,
} from '../products/product-stock.util';
import {
  ORDER_RICH_TEXT_MAX_LENGTH,
  hasRichTextContent,
  plainTextFromHtml,
  sanitizeRichTextHtml,
} from './rich-text.util';

/** Tolerancia de punto flotante al comparar cantidades. */
const QUANTITY_EPSILON = 1e-9;

@Injectable()
export class OrdersService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly customers: CustomerRepository,
    private readonly products: ProductRepository,
    private readonly orderTasks: OrderTasksService,
    private readonly printJobs: PrintJobsService,
    private readonly costCalculator: CostCalculatorService,
    private readonly store: StoreService,
  ) {}

  findAll(filters: OrderListFilters = {}): Order[] {
    const orders = filterOrders([...this.orders.findAll()], filters);
    return orders.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  findOne(id: string): Order {
    const order = this.orders.findById(id);
    if (!order) {
      throw new NotFoundException(`Pedido ${id} no encontrado`);
    }
    return order;
  }

  getOverview(id: string): OrderOverview {
    const order = this.findOne(id);
    const sourceQuote = this.store.quotes.find((quote) => quote.orderId === id);

    return {
      order,
      ...(sourceQuote ? { sourceQuote: { id: sourceQuote.id } } : {}),
      tasks: this.printJobs.findByOrderId(id),
      alerts: this.orderTasks.buildOperationalAlerts(order),
      priceNotices: listOrderPriceNotices(order, (productId, item) => {
        const product = this.products.findById(productId);
        return product
          ? this.costCalculator.productSalePrice(product, item.characteristics)
          : undefined;
      }),
    };
  }

  applyCatalogPrices(id: string): Order {
    const order = this.findOne(id);
    this.assertPriceDecisionAllowed(order);
    const previousTotal = order.total;
    const changes: Array<{
      index: number;
      productId: string;
      productName: string;
      previousUnitPrice: number;
    }> = [];

    order.items.forEach((item, index) => {
      if (!item.productId || item.unitPriceManual === true) return;
      const product = this.products.findById(item.productId);
      const listPrice = item.listUnitPrice ?? item.unitPrice;
      if (!product) return;
      const salePrice = this.costCalculator.productSalePrice(
        product,
        item.characteristics,
      );
      if (salePrice === listPrice) return;
      changes.push({
        index,
        productId: item.productId,
        productName: lineDisplayName(item),
        previousUnitPrice: item.unitPrice,
      });
      // El precio de catálogo es el de venta (lista − descuento del producto);
      // el mayorista se reaplica después.
      item.unitPrice = salePrice;
      delete item.listUnitPrice;
    });

    if (!changes.length) return order;

    const priced = this.priceOrderItems(
      order.items,
      order.priceType ?? PriceType.LISTA,
      order.customerId,
    );
    order.items = priced.items;
    order.wholesaleApplied = priced.wholesaleApplied;
    order.total = this.calculateTotal(
      order.items,
      normalizeDiscountFields(order),
    );
    for (const line of changes) {
      appendOrderPriceHistory(order, {
        trigger: 'product_update',
        itemIndex: line.index,
        productId: line.productId,
        productName: line.productName,
        previousUnitPrice: line.previousUnitPrice,
        newUnitPrice:
          order.items[line.index]?.unitPrice ?? line.previousUnitPrice,
        previousOrderTotal: previousTotal,
        newOrderTotal: order.total,
      });
    }
    return this.orders.save(order);
  }

  keepCatalogPrices(id: string): Order {
    const order = this.findOne(id);
    this.assertPriceDecisionAllowed(order);
    let changed = false;

    order.items.forEach((item, index) => {
      if (!item.productId || item.unitPriceManual === true) return;
      const product = this.products.findById(item.productId);
      const listPrice = orderLineListPrice(item);
      if (!product) return;
      const salePrice = this.costCalculator.productSalePrice(
        product,
        item.characteristics,
      );
      if (salePrice === listPrice) return;
      const kept = rememberKeptLinePrice(
        order,
        index,
        listPrice,
        salePrice,
        item.productId,
        lineDisplayName(item),
      );
      if (kept) changed = true;
    });

    if (!changed) return order;
    return this.orders.save(order);
  }

  /**
   * `keepQuotedPrices`: el pedido viene de un presupuesto aceptado y conserva
   * sus precios tal cual (§16.2); no se reaplica el mayorista.
   */
  create(
    data: CreateOrderDto,
    options: {
      keepQuotedPrices?: { wholesaleApplied: boolean };
      createdByAgent?: boolean;
    } = {},
  ): Order {
    const { customerId, customerName, customer } = this.resolveCustomer(
      data.customerId,
    );
    if (!data.dueDate?.trim()) {
      throw new BadRequestException('La fecha de entrega es obligatoria');
    }
    this.assertDueDateAfterToday(data.dueDate);

    const priceType =
      data.priceType ?? this.defaultPriceTypeForCustomer(customer);
    // Las líneas de un presupuesto ya estaban guardadas: se conservan.
    const normalizedItems = this.normalizeOrderItems(
      data.items,
      options.keepQuotedPrices ? data.items : [],
    );
    const priced = options.keepQuotedPrices
      ? {
          items: normalizedItems,
          wholesaleApplied: options.keepQuotedPrices.wholesaleApplied,
        }
      : this.priceOrderItems(normalizedItems, priceType, customerId, customer);
    const items = priced.items;
    const services = this.normalizeServices(items);
    const discount = normalizeDiscountFields(data);
    const total = this.calculateTotal(items, discount);
    // Pedido que viene de un presupuesto: se copia el motivo sin bloquear.
    const lossFields = this.resolveLossReasonFields(items, total, data, {
      allowMissing: !!options.keepQuotedPrices,
    });
    const order: Order = {
      id: this.orders.nextId(),
      createdAt: new Date().toISOString(),
      customerId,
      customerName,
      services,
      items,
      status: OrderStatus.PENDIENTE,
      priceType,
      wholesaleApplied: priced.wholesaleApplied,
      salesChannel: this.normalizeSalesChannel(data.salesChannel),
      total,
      discountPercent: discount.discountPercent,
      discountAmount: discount.discountAmount,
      lossReason: lossFields.lossReason,
      lossReasonNote: lossFields.lossReasonNote,
      description: this.normalizeDescription(data.description),
      attachments: sanitizeDocumentAttachments(data.attachments),
      notes: data.notes?.trim() || undefined,
      dueDate: data.dueDate.trim(),
      responsibleUserId: data.responsibleUserId?.trim() || undefined,
      statusHistory: [],
      priceHistory: [],
      deliveryHistory: [],
      ...(options.createdByAgent ? { createdByAgent: true } : {}),
    };
    appendOrderStatusHistory(
      order,
      null,
      order.status,
      'auto',
      order.createdAt,
    );
    if (order.lossReason) {
      this.appendLossSaleHistory(order, 0, order.total);
    }
    this.orders.create(order);
    this.orderTasks.syncOrderTasks(order);
    return order;
  }

  /**
   * Para cada línea que llega, la posición que tenía en el pedido guardado
   * (undefined si es nueva). Las líneas no traen id: primero se busca la misma
   * línea (servicio, producto, nombre y lo elegido) en cualquier posición, así quitar una
   * línea no corre las demás; después, en la misma posición, el mismo servicio
   * y producto (línea renombrada).
   */
  private matchPreviousItems(
    incoming: OrderItem[],
    current: OrderItem[],
  ): Array<number | undefined> {
    const used = new Set<number>();
    const sameLine = (a: OrderItem, b: OrderItem, withName: boolean) =>
      a.serviceType === b.serviceType &&
      a.productId === b.productId &&
      (!withName ||
        (a.productName === b.productName &&
          selectionKey(a.characteristics) === selectionKey(b.characteristics)));

    const byLine = incoming.map((item) => {
      const index = current.findIndex(
        (previous, i) => !used.has(i) && sameLine(previous, item, true),
      );
      if (index < 0) return undefined;
      used.add(index);
      return index;
    });

    return byLine.map((match, index) => {
      if (match !== undefined) return match;
      const previous = current[index];
      if (
        !previous ||
        used.has(index) ||
        !sameLine(previous, incoming[index], false)
      ) {
        return undefined;
      }
      used.add(index);
      return index;
    });
  }

  /**
   * Los contadores de cumplimiento (hecho, reservado, entregado) los maneja el
   * servidor: un PATCH con líneas viejas no debe pisarlos. Se conservan de la
   * línea guardada que corresponde a cada una (`matchPreviousItems`).
   */
  private keepFulfillmentCounters(
    incoming: OrderItem[],
    current: OrderItem[],
    previousIndexes: Array<number | undefined>,
  ): OrderItem[] {
    return incoming.map((item, index) => {
      const previousIndex = previousIndexes[index];
      const previous =
        previousIndex === undefined ? undefined : current[previousIndex];
      if (!previous) {
        return item;
      }
      return {
        ...item,
        deliveredQuantity: previous.deliveredQuantity ?? 0,
        reservedQuantity: previous.reservedQuantity ?? 0,
        productionRequiredQuantity: previous.productionRequiredQuantity ?? 0,
        producedQuantity: previous.producedQuantity ?? 0,
        deliveredFromProductionQuantity:
          previous.deliveredFromProductionQuantity ?? 0,
      };
    });
  }

  /** Sin `canEditClosed` (no admin) no cambian ítems ni total de un pedido entregado o cancelado. */
  update(id: string, data: UpdateOrderDto, canEditClosed = true): Order {
    const current = this.orders.findById(id);
    if (!current) {
      throw new NotFoundException(`Pedido ${id} no encontrado`);
    }

    let customerId = current.customerId;
    let customerName = current.customerName;
    let customer: Customer | undefined;

    if (data.customerId !== undefined) {
      const resolved = this.resolveCustomer(data.customerId);
      customerId = resolved.customerId;
      customerName = resolved.customerName;
      customer = resolved.customer;
    }

    const priceType = data.priceType ?? current.priceType ?? PriceType.LISTA;
    const shouldReprice =
      data.priceType !== undefined ||
      data.customerId !== undefined ||
      data.items !== undefined;

    const incomingItems =
      data.items !== undefined
        ? this.normalizeOrderItems(data.items, current.items)
        : undefined;
    const previousIndexes = incomingItems
      ? this.matchPreviousItems(incomingItems, current.items)
      : undefined;
    let items =
      incomingItems && previousIndexes
        ? this.keepFulfillmentCounters(
            incomingItems,
            current.items,
            previousIndexes,
          )
        : current.items;
    let wholesaleApplied = current.wholesaleApplied === true;

    if (data.items !== undefined) {
      for (const item of items) {
        const delivered = item.deliveredQuantity ?? 0;
        if (Number(item.quantity) < delivered - 1e-9) {
          throw new BadRequestException(
            `"${lineDisplayName(item)}": ya se entregaron ${delivered}, la cantidad no puede ser menor`,
          );
        }
      }
    }

    if (shouldReprice) {
      const priced = this.priceOrderItems(
        items,
        priceType,
        customerId,
        customer,
      );
      items = priced.items;
      wholesaleApplied = priced.wholesaleApplied;
    }

    const services =
      data.items !== undefined
        ? this.normalizeServices(items)
        : current.services;

    if (
      data.responsibleUserId !== undefined &&
      !data.responsibleUserId.trim()
    ) {
      throw new BadRequestException('El responsable es obligatorio');
    }

    if (data.dueDate !== undefined && !data.dueDate.trim()) {
      throw new BadRequestException('La fecha de entrega es obligatoria');
    }
    if (data.dueDate !== undefined) {
      this.assertDueDateAfterToday(data.dueDate);
    }

    if (data.status !== undefined && data.status !== current.status) {
      throw new BadRequestException(
        'El estado normal del pedido se deriva automáticamente',
      );
    }

    const discount = normalizeDiscountFields({
      discountPercent:
        data.discountPercent !== undefined
          ? data.discountPercent
          : current.discountPercent,
      discountAmount:
        data.discountAmount !== undefined
          ? data.discountAmount
          : current.discountAmount,
    });

    const salesChannel =
      data.salesChannel !== undefined
        ? this.normalizeSalesChannel(data.salesChannel)
        : current.salesChannel;

    const newTotal = this.calculateTotal(items, discount);
    if (
      !canEditClosed &&
      (current.status === OrderStatus.ENTREGADO ||
        current.status === OrderStatus.CANCELADO) &&
      (data.items !== undefined || toCents(newTotal) !== toCents(current.total))
    ) {
      throw new ForbiddenException(
        'Solo un administrador puede cambiar los ítems o el total de un pedido entregado o cancelado',
      );
    }
    const paidSoFar = paidCents(current);
    if (
      toCents(newTotal) !== toCents(current.total) &&
      toCents(newTotal) < paidSoFar
    ) {
      throw new BadRequestException(
        `Ya se cobraron $${paidSoFar / 100}; el total no puede ser menor`,
      );
    }

    // El motivo se exige al tocar precios, líneas o descuento (o al mandarlo).
    const pricingTouched =
      data.items !== undefined ||
      data.discountPercent !== undefined ||
      data.discountAmount !== undefined ||
      data.priceType !== undefined ||
      data.lossReason !== undefined;
    const lossFields = pricingTouched
      ? this.resolveLossReasonFields(items, newTotal, {
          lossReason: data.lossReason ?? current.lossReason,
          lossReasonNote:
            data.lossReason !== undefined
              ? data.lossReasonNote
              : (data.lossReasonNote ?? current.lossReasonNote),
        })
      : {
          lossReason: current.lossReason,
          lossReasonNote: current.lossReasonNote,
        };

    const updated: Order = {
      ...current,
      ...data,
      lossReason: lossFields.lossReason,
      lossReasonNote: lossFields.lossReasonNote,
      customerId,
      customerName,
      services,
      items,
      priceType,
      wholesaleApplied,
      salesChannel,
      total: newTotal,
      discountPercent: discount.discountPercent,
      discountAmount: discount.discountAmount,
      description:
        data.description !== undefined
          ? this.normalizeDescription(data.description)
          : current.description,
      attachments:
        data.attachments !== undefined
          ? sanitizeDocumentAttachments(data.attachments)
          : (current.attachments ?? []),
      notes:
        data.notes !== undefined
          ? data.notes.trim() || undefined
          : current.notes,
      responsibleUserId:
        data.responsibleUserId !== undefined
          ? data.responsibleUserId.trim()
          : current.responsibleUserId,
      dueDate:
        data.dueDate !== undefined ? data.dueDate.trim() : current.dueDate,
      statusHistory: current.statusHistory ?? [],
    };

    if (updated.status !== current.status) {
      appendOrderStatusHistory(
        updated,
        current.status,
        updated.status,
        'manual',
      );
    }

    const previousDiscount = describeOrderDiscount({
      discountPercent: current.discountPercent,
      discountAmount: current.discountAmount,
    });
    const nextDiscount = describeOrderDiscount(discount);
    if (previousDiscount !== nextDiscount) {
      appendOrderPriceHistory(updated, {
        trigger: 'discount_change',
        itemIndex: -1,
        productId: '',
        productName: 'Descuento',
        previousUnitPrice: 0,
        newUnitPrice: 0,
        previousOrderTotal: current.total,
        newOrderTotal: newTotal,
        previousDiscountLabel: previousDiscount,
        newDiscountLabel: nextDiscount,
      });
    }

    if (
      updated.lossReason &&
      (updated.lossReason !== current.lossReason ||
        updated.lossReasonNote !== current.lossReasonNote)
    ) {
      this.appendLossSaleHistory(updated, current.total, newTotal);
    }

    this.orders.save(updated);
    if (previousIndexes) {
      this.orderTasks.remapItemTasks(id, previousIndexes);
    }
    this.orderTasks.syncOrderTasks(updated);
    return updated;
  }

  private appendLossSaleHistory(
    order: Order,
    previousTotal: number,
    newTotal: number,
  ): void {
    appendOrderPriceHistory(order, {
      trigger: 'loss_sale',
      itemIndex: -1,
      productId: '',
      productName: 'Venta a pérdida',
      previousUnitPrice: 0,
      newUnitPrice: 0,
      previousOrderTotal: previousTotal,
      newOrderTotal: newTotal,
      lossReason: order.lossReason,
      lossReasonNote: order.lossReasonNote,
    });
  }

  updateStatus(id: string, status: OrderStatus): Order {
    const order = this.findOne(id);
    if (order.status === status) {
      throw new BadRequestException(
        status === OrderStatus.CANCELADO
          ? 'El pedido ya está cancelado'
          : 'El pedido ya está en ese estado',
      );
    }
    if (
      order.status === OrderStatus.ENTREGADO &&
      status === OrderStatus.CANCELADO
    ) {
      throw new BadRequestException('Un pedido entregado no se puede cancelar');
    }
    if (
      status !== OrderStatus.CANCELADO &&
      !(
        order.status === OrderStatus.CANCELADO &&
        status === OrderStatus.PENDIENTE
      )
    ) {
      throw new BadRequestException(
        'Solo se permite cancelar o reabrir manualmente un pedido',
      );
    }
    const previousStatus = order.status;
    order.status = status;
    if (!order.statusHistory) {
      order.statusHistory = [];
    }
    appendOrderStatusHistory(order, previousStatus, status, 'manual');
    if (status === OrderStatus.CANCELADO) {
      this.orderTasks.releaseReservations(order);
    } else {
      this.orderTasks.reopenPrepareTask(order.id);
    }
    this.orderTasks.syncOrderTasks(order);
    return this.orders.save(order);
  }

  remove(id: string): void {
    // Cancelar algo ya cancelado no hace nada (evita historial duplicado).
    if (this.findOne(id).status === OrderStatus.CANCELADO) return;
    this.updateStatus(id, OrderStatus.CANCELADO);
  }

  addPayment(
    id: string,
    data: {
      amount: number;
      deposit?: boolean;
      method?: PaymentMethod;
      account?: TreasuryAccount;
      fee?: number;
    },
  ): Order {
    const order = this.findOne(id);
    if (order.status === OrderStatus.CANCELADO) {
      throw new BadRequestException('No se puede cobrar un pedido cancelado');
    }

    const amountCents = toCents(data.amount);
    if (amountCents <= 0) {
      throw new BadRequestException('El monto debe ser mayor a cero');
    }
    if (amountCents > outstandingCents(order)) {
      throw new BadRequestException('El monto supera el saldo pendiente');
    }

    const feeCents = toCents(data.fee ?? 0);
    if (feeCents < 0) {
      throw new BadRequestException('La comisión no puede ser negativa');
    }
    if (feeCents > amountCents) {
      throw new BadRequestException('La comisión no puede superar el monto');
    }

    const method = data.method ?? PaymentMethod.EFECTIVO;
    const account = data.account ?? defaultAccountForMethod(method);

    order.payments ??= [];
    order.payments.push({
      id: `${order.id}-pay-${order.payments.length + 1}`,
      amount: amountCents / 100,
      deposit: data.deposit === true,
      createdAt: new Date().toISOString(),
      method,
      account,
      fee: feeCents / 100,
    });
    return this.orders.save(order);
  }

  /** Marca (o corrige) la factura C del pedido (§29.4). Queda en el historial. */
  markInvoice(id: string, data: { number: string; issuedAt?: string }): Order {
    const order = this.findOne(id);
    if (order.status === OrderStatus.CANCELADO) {
      throw new BadRequestException('No se puede facturar un pedido cancelado');
    }
    const invoice = buildSaleInvoice(data.number, data.issuedAt);
    assertInvoiceNumberFree(
      invoice.number,
      this.orders.findAll(),
      this.store.retailSales,
      { orderId: order.id },
    );
    order.invoice = invoice;
    appendActivity(order, {
      kind: 'invoice',
      detail: `Factura C ${invoice.number} marcada`,
    });
    return this.orders.save(order);
  }

  removeInvoice(id: string): Order {
    const order = this.findOne(id);
    if (!order.invoice) {
      throw new BadRequestException('El pedido no tiene factura marcada');
    }
    const previous = order.invoice.number;
    order.invoice = undefined;
    appendActivity(order, {
      kind: 'invoice',
      detail: `Factura C ${previous} quitada`,
    });
    return this.orders.save(order);
  }

  /** Registra un aviso por WhatsApp (enviado por Meta o copiado) en el historial. */
  logWhatsApp(
    id: string,
    data: { templateId: string; templateName: string; via: 'send' | 'copy' },
  ): Order {
    const order = this.findOne(id);
    appendActivity(order, {
      kind: 'whatsapp',
      detail: `${data.via === 'copy' ? 'Mensaje copiado' : 'WhatsApp enviado'}: ${data.templateName.trim()}`,
      templateId: data.templateId,
      via: data.via,
    });
    return this.orders.save(order);
  }

  voidPayment(id: string, paymentId: string, reason: string): Order {
    const order = this.findOne(id);
    const trimmed = (reason ?? '').trim();
    if (!trimmed) {
      throw new BadRequestException('El motivo de la anulación es obligatorio');
    }
    const payment = (order.payments ?? []).find((p) => p.id === paymentId);
    if (!payment) {
      throw new NotFoundException('Pago no encontrado');
    }
    if (payment.voidedAt) {
      throw new BadRequestException('El pago ya está anulado');
    }
    payment.voidedAt = new Date().toISOString();
    payment.voidReason = trimmed;
    return this.orders.save(order);
  }

  deliver(id: string, lines: OrderDeliveryLine[]): Order {
    return this.applyDelivery(id, lines, { force: false });
  }

  /** Entrega forzada de todo lo pendiente; archiva tareas abiertas al pasar a ENTREGADO. */
  deliverAll(id: string): Order {
    const order = this.findOne(id);
    if (order.status === OrderStatus.CANCELADO) {
      throw new BadRequestException('No se puede entregar un pedido cancelado');
    }
    if (order.status === OrderStatus.ENTREGADO) {
      throw new BadRequestException('El pedido ya está entregado');
    }
    const lines: OrderDeliveryLine[] = order.items
      .map((item, orderItemIndex) => ({
        orderItemIndex,
        quantity: Math.max(item.quantity - (item.deliveredQuantity ?? 0), 0),
      }))
      .filter((line) => line.quantity > 0);
    if (!lines.length) {
      throw new BadRequestException(
        'No hay cantidades pendientes para entregar',
      );
    }
    return this.applyDelivery(id, lines, { force: true });
  }

  private applyDelivery(
    id: string,
    lines: OrderDeliveryLine[],
    options: { force: boolean },
  ): Order {
    const order = this.findOne(id);
    if (order.status === OrderStatus.CANCELADO) {
      throw new BadRequestException('No se puede entregar un pedido cancelado');
    }
    if (!lines?.length) {
      throw new BadRequestException('La entrega debe incluir al menos un ítem');
    }

    const normalized = lines.map((line) => ({
      orderItemIndex: Number(line.orderItemIndex),
      quantity: Number(line.quantity),
    }));
    const seen = new Set<number>();
    const stockNeeded: { item: OrderItem; quantity: number }[] = [];
    for (const line of normalized) {
      if (
        !Number.isInteger(line.orderItemIndex) ||
        !Number.isFinite(line.quantity) ||
        line.quantity <= 0 ||
        seen.has(line.orderItemIndex)
      ) {
        throw new BadRequestException('Línea de entrega inválida o duplicada');
      }
      seen.add(line.orderItemIndex);
      const item = order.items[line.orderItemIndex];
      if (!item) {
        throw new BadRequestException('El ítem de entrega no existe');
      }
      const pending = item.quantity - (item.deliveredQuantity ?? 0);
      if (line.quantity > pending + QUANTITY_EPSILON) {
        throw new BadRequestException(
          `No hay cantidad disponible para entregar "${lineDisplayName(item)}"`,
        );
      }
      if (options.force) continue;

      const available = item.productId
        ? (item.reservedQuantity ?? 0) +
          Math.max(
            (item.producedQuantity ?? 0) -
              (item.deliveredFromProductionQuantity ?? 0),
            0,
          )
        : this.serviceDeliverableQuantity(order, item, line.orderItemIndex);
      if (line.quantity > available + QUANTITY_EPSILON) {
        throw new BadRequestException(
          available <= 0 && !item.productId
            ? `No se puede entregar "${lineDisplayName(item)}": la tarea todavía no está terminada`
            : `No hay cantidad disponible para entregar "${lineDisplayName(item)}"`,
        );
      }

      const reserved = Math.min(line.quantity, item.reservedQuantity ?? 0);
      if (reserved > 0 && item.productId) {
        stockNeeded.push({ item, quantity: reserved });
      }
    }
    this.assertPhysicalStock(stockNeeded);

    // Primero las líneas con todo elegido: las viejas toman de lo que quede.
    for (const line of this.completeSelectionFirst(order, normalized)) {
      const item = order.items[line.orderItemIndex];
      const fromStock = Math.min(line.quantity, item.reservedQuantity ?? 0);
      if (fromStock > 0 && item.productId) {
        const product = this.products.findById(item.productId);
        if (product) {
          // Sin `force` ya se validó en el primer pase.
          const take = options.force
            ? Math.min(
                fromStock,
                physicalStockFor(
                  product,
                  item.characteristics,
                  variantContext(this.store),
                ),
              )
            : fromStock;
          if (take > 0) this.takeStock(order, item, product, take);
        }
        item.reservedQuantity = (item.reservedQuantity ?? 0) - fromStock;
      }
      if (options.force && item.productId) {
        this.settleUncoveredDelivery(order, line, item, fromStock);
      }
      item.deliveredFromProductionQuantity =
        (item.deliveredFromProductionQuantity ?? 0) +
        (line.quantity - fromStock);
      item.deliveredQuantity = (item.deliveredQuantity ?? 0) + line.quantity;
      this.deductSupplyStockOnDelivery(item, line.quantity);
      this.deductPackagingStockOnDelivery(item, line.quantity);
    }

    order.deliveryHistory ??= [];
    order.deliveryHistory.push({
      id: `delivery-${order.deliveryHistory.length + 1}`,
      deliveredAt: new Date().toISOString(),
      items: normalized,
    });
    this.orderTasks.syncOrderStatusFromTasks(order.id);
    return this.orders.save(order);
  }

  /**
   * Stock físico: se valida antes de mutar nada. Varias líneas pueden compartir
   * producto (o celda), por eso se descuenta sobre una copia.
   */
  private assertPhysicalStock(
    needed: { item: OrderItem; quantity: number }[],
  ): void {
    const context = variantContext(this.store);
    const copies = new Map<string, Product>();
    const ordered = [...needed].sort(
      (a, b) =>
        Number(this.hasCompleteSelection(b.item)) -
        Number(this.hasCompleteSelection(a.item)),
    );
    for (const { item, quantity } of ordered) {
      const productId = item.productId as string;
      const product = this.products.findById(productId);
      const copy =
        copies.get(productId) ?? (product ? { ...product } : undefined);
      if (
        !copy ||
        physicalStockFor(copy, item.characteristics, context) <
          quantity - QUANTITY_EPSILON
      ) {
        throw new BadRequestException(
          `Stock físico inconsistente para "${lineDisplayName(item)}"`,
        );
      }
      moveStock(copy, item.characteristics, -quantity, context);
      copies.set(productId, copy);
    }
  }

  private hasCompleteSelection(item: OrderItem): boolean {
    const product = item.productId
      ? this.products.findById(item.productId)
      : undefined;
    return (
      !product ||
      isCompleteSelection(
        product,
        item.characteristics,
        variantContext(this.store),
      )
    );
  }

  private completeSelectionFirst<T extends { orderItemIndex: number }>(
    order: Order,
    lines: T[],
  ): T[] {
    return [...lines].sort(
      (a, b) =>
        Number(this.hasCompleteSelection(order.items[b.orderItemIndex])) -
        Number(this.hasCompleteSelection(order.items[a.orderItemIndex])),
    );
  }

  private takeStock(
    order: Order,
    item: OrderItem,
    product: Product,
    quantity: number,
  ): void {
    moveStock(
      product,
      item.characteristics,
      -quantity,
      variantContext(this.store),
      productReservations(this.store, product.id, order.id),
    );
    this.products.save(product);
  }

  /**
   * Entrega forzada: unidades de un producto que no estaban reservadas ni
   * producidas. Si hay una tarea de producción abierta, sus insumos se
   * descuentan al darla por hecha (no se descuenta acá para no duplicar). Si no,
   * salen del stock terminado y lo que falte descuenta los insumos de la receta.
   */
  private settleUncoveredDelivery(
    order: Order,
    line: { orderItemIndex: number; quantity: number },
    item: OrderItem,
    fromStock: number,
  ): void {
    const producedAvailable = Math.max(
      (item.producedQuantity ?? 0) -
        (item.deliveredFromProductionQuantity ?? 0),
      0,
    );
    const uncovered = Math.max(
      line.quantity - fromStock - producedAvailable,
      0,
    );
    if (uncovered <= 0 || !item.productId) return;
    if (this.orderTasks.hasOpenProductionTask(order.id, line.orderItemIndex)) {
      return;
    }
    const product = this.products.findById(item.productId);
    const physical = product
      ? physicalStockFor(
          product,
          item.characteristics,
          variantContext(this.store),
        )
      : 0;
    const take = Math.min(uncovered, Math.max(physical, 0));
    if (product && take > 0) {
      this.takeStock(order, item, product, take);
    }
    if (uncovered - take > 0) {
      this.orderTasks.consumeSuppliesForDeliveredUnits(
        order,
        line.orderItemIndex,
        uncovered - take,
      );
    }
  }

  /**
   * Insumo suelto vinculado al inventario: descuenta al entregar.
   * Texto libre o supply inexistente: solo marca entregado.
   * Si el stock no alcanza, descuenta hasta 0 (no bloquea).
   */
  private deductSupplyStockOnDelivery(
    item: OrderItem,
    deliveredQty: number,
  ): void {
    if (!isSupplyOrderLine(item.serviceType) || !(deliveredQty > 0)) return;
    const supplyLine = (item.estampadoSupplies ?? []).find(
      (line) => !!line.supplyId?.trim() && Number(line.quantity) > 0,
    );
    if (!supplyLine?.supplyId) return;

    const supply = this.store.getSupplyById(supplyLine.supplyId);
    if (!supply) return;

    const itemQty = Math.max(Number(item.quantity) || 0, 1);
    const lineQty = Number(supplyLine.quantity) || 0;
    const amount = deliveredQty * (lineQty / itemQty);
    if (!(amount > 0)) return;

    const available = Number(supply.quantity) || 0;
    const take = Math.min(available, amount);
    if (!(take > 0)) return;

    applyStockChange(this.store, supply, -take, 'delivery');
  }

  /**
   * Packaging de la línea (y de las piezas si el combo lo suma): descuenta al
   * entregar, por cada entrega. Si el stock no alcanza, baja hasta 0 sin bloquear (§27.5).
   */
  private deductPackagingStockOnDelivery(
    item: OrderItem,
    deliveredQty: number,
  ): void {
    const consumption = packagingConsumptionOnDelivery(
      item,
      deliveredQty,
      (productId) => this.products.findById(productId),
    );
    for (const { supplyId, amount } of consumption) {
      const supply = this.store.getSupplyById(supplyId);
      if (!supply) continue;
      const take = Math.min(Number(supply.quantity) || 0, amount);
      if (!(take > 0)) continue;
      applyStockChange(this.store, supply, -take, 'delivery');
    }
  }

  private normalizeServices(items: OrderItem[]): ServiceType[] {
    return [
      ...new Set(
        items
          .map((item) => item.serviceType)
          .filter((serviceType) => isAreaService(serviceType)),
      ),
    ];
  }

  /** `previous`: líneas ya guardadas, que se conservan sin exigir la elección. */
  normalizeOrderItems(
    items: OrderItem[],
    previous: OrderItem[] = [],
  ): OrderItem[] {
    const saved = [...previous];
    return normalizeIncomingOrderItems(items, {
      resolveOrderUnitPrice: (
        serviceType,
        productId,
        clientUnitPrice,
        selection,
      ) =>
        this.costCalculator.resolveOrderUnitPrice(
          serviceType,
          productId,
          clientUnitPrice,
          selection,
        ),
      findProductById: (productId) => this.products.findById(productId),
      resolveSelection: (item, productId, line) => {
        const product = this.products.findById(productId);
        if (!product?.characteristics?.length) return undefined;
        const kept = saved.findIndex(
          (entry) =>
            entry.productId === productId &&
            entry.serviceType === item.serviceType &&
            selectionKey(entry.characteristics) ===
              selectionKey(item.characteristics),
        );
        if (kept >= 0) return saved.splice(kept, 1)[0].characteristics;
        return resolveSelection(
          product,
          item.characteristics,
          variantContext(this.store),
          line,
        );
      },
    });
  }

  /**
   * Detecta venta a pérdida y valida el motivo (§16). Sin pérdida devuelve
   * el motivo vacío (se limpia al guardar). Con pérdida y sin motivo → 400.
   */
  resolveLossReasonFields(
    items: OrderItem[],
    total: number,
    fields: LossReasonFields,
    options: { allowMissing?: boolean } = {},
  ): { lossReason?: string; lossReasonNote?: string; loss: LossSaleResult } {
    const loss = detectLossSale(
      items,
      total,
      (item) => this.resolveItemUnitCost(item),
      (item) => this.costCalculator.resolveOrderItemLineCost(item),
    );
    return { ...resolveLossReason(loss, fields, options), loss };
  }

  private calculateTotal(
    items: OrderItem[],
    discount: ReturnType<typeof normalizeDiscountFields>,
  ): number {
    const subtotal = calculateOrderItemsSubtotal(items);
    return calculateTotalWithDiscount(subtotal, discount);
  }

  private normalizeDescription(description?: string): string | undefined {
    const sanitized = sanitizeRichTextHtml(description);
    if (!hasRichTextContent(sanitized)) return undefined;

    const plainLength = plainTextFromHtml(sanitized).length;
    if (plainLength > ORDER_RICH_TEXT_MAX_LENGTH) {
      throw new BadRequestException(
        `La descripción no puede superar los ${ORDER_RICH_TEXT_MAX_LENGTH} caracteres`,
      );
    }

    return sanitized;
  }

  private assertDueDateAfterToday(dueDate: string): void {
    if (!isDueDateAfterToday(dueDate)) {
      throw new BadRequestException(DUE_DATE_AFTER_TODAY_MESSAGE);
    }
  }

  private assertPriceDecisionAllowed(order: Order): void {
    if (order.status === OrderStatus.CANCELADO) {
      throw new BadRequestException(
        'No se puede cambiar el precio de un pedido cancelado',
      );
    }
  }

  /** Servicios: solo se entrega si la tarea correspondiente está terminada (§15). */
  private serviceDeliverableQuantity(
    order: Order,
    item: OrderItem,
    itemIndex: number,
  ): number {
    const pending = Math.max(item.quantity - (item.deliveredQuantity ?? 0), 0);
    if (pending <= 0) return 0;

    if (!isAreaService(item.serviceType)) {
      return pending;
    }

    const tasks = this.printJobs.findByOrderId(order.id);
    if (isDesignPrintConfigured(item)) {
      const productionDone = tasks.some(
        (task) =>
          task.orderItemIndex === itemIndex &&
          task.taskType === TaskType.PRODUCTION &&
          task.status === PrintJobStatus.TERMINADO,
      );
      if (!productionDone) return 0;
      const producedLeft = Math.max(
        (item.producedQuantity ?? 0) -
          (item.deliveredFromProductionQuantity ?? 0),
        0,
      );
      return Math.min(pending, producedLeft || pending);
    }

    const serviceDone = tasks.some(
      (task) =>
        task.orderItemIndex === itemIndex &&
        task.taskType === TaskType.SERVICE &&
        task.status === PrintJobStatus.TERMINADO,
    );
    return serviceDone ? pending : 0;
  }

  private resolveCustomer(customerId?: string | null): {
    customerId: string | null;
    customerName: string;
    customer: Customer;
  } {
    const trimmed = customerId?.trim();
    if (!trimmed) {
      throw new BadRequestException('El pedido requiere un cliente asociado');
    }

    const customer = this.customers.findById(trimmed);
    if (!customer) {
      throw new BadRequestException('Cliente no válido');
    }

    return {
      customerId: customer.id,
      customerName: customer.name,
      customer,
    };
  }

  private defaultPriceTypeForCustomer(customer?: Customer | null): PriceType {
    return customer?.type === CustomerType.REVENDEDOR
      ? PriceType.MAYORISTA
      : PriceType.LISTA;
  }

  private normalizeSalesChannel(
    value?: SalesChannel | null,
  ): SalesChannel | undefined {
    if (value == null) return undefined;
    return value;
  }

  private priceOrderItems(
    items: OrderItem[],
    priceType: PriceType,
    customerId?: string | null,
    customer?: Customer | null,
  ): { items: OrderItem[]; wholesaleApplied: boolean } {
    const resolvedCustomer =
      customer ??
      (customerId ? this.customers.findById(customerId) : undefined) ??
      null;
    const settings = normalizeWholesaleDiscount(
      this.store.generalSettings.wholesaleDiscount,
    );
    return applyWholesalePricing(items, {
      priceType,
      customer: resolvedCustomer,
      settings,
      resolveUnitCost: (item) => this.resolveItemUnitCost(item),
    });
  }

  /** Costo unitario de una línea (piso del precio mayorista, §16.1). */
  resolveItemUnitCost(
    item: Parameters<CostCalculatorService['resolveOrderItemUnitCost']>[0],
  ): number {
    return this.costCalculator.resolveOrderItemUnitCost(item);
  }
}
