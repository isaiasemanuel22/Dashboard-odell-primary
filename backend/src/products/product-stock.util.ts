import { OrderStatus } from '../common/enums';
import {
  OptionRef,
  Order,
  Product,
  ProductStockOverview,
} from '../common/interfaces';
import { StoreService } from '../store/store.service';
import {
  isCompleteSelection,
  matchesSelection,
  stockDimensions,
  variantAvailability,
  VariantContext,
  VariantReservation,
} from './product-variants.util';
import {
  normalizeProductComponents,
  productUsesPieceAssembly,
} from './product-component.util';

export function getTotalReservedForProduct(
  store: StoreService,
  productId: string,
  excludeOrderId?: string,
): number {
  return store.orders.reduce((sum, order) => {
    if (order.id === excludeOrderId) {
      return sum;
    }

    if (
      order.status === OrderStatus.CANCELADO ||
      order.status === OrderStatus.ENTREGADO
    ) {
      return sum;
    }

    return (
      sum +
      order.items
        .filter((line) => line.productId === productId)
        .reduce((subtotal, line) => subtotal + (line.reservedQuantity ?? 0), 0)
    );
  }, 0);
}

export function variantContext(store: StoreService): VariantContext {
  return {
    characteristics: store.characteristics,
    colors: store.generalSettings.colors ?? [],
  };
}

/** Reservas de pedidos abiertos, con lo elegido en cada línea. */
export function productReservations(
  store: StoreService,
  productId: string,
  excludeOrderId?: string,
): VariantReservation[] {
  return store.orders
    .filter(
      (order) =>
        order.id !== excludeOrderId &&
        order.status !== OrderStatus.CANCELADO &&
        order.status !== OrderStatus.ENTREGADO,
    )
    .flatMap((order) => order.items)
    .filter(
      (line) =>
        line.productId === productId && (line.reservedQuantity ?? 0) > 0,
    )
    .map((line) => ({
      selection: line.characteristics,
      quantity: line.reservedQuantity ?? 0,
    }));
}

/** Stock por combinación; undefined si ninguna característica separa stock. */
export function buildProductVariantAvailability(
  store: StoreService,
  productId: string,
  excludeOrderId?: string,
) {
  const product = store.getProductById(productId);
  const context = variantContext(store);
  if (!product || !stockDimensions(product, context).length) return undefined;
  return variantAvailability(
    product,
    context,
    productReservations(store, productId, excludeOrderId),
  );
}

/**
 * Reparte el stock terminado entre las líneas de un pedido: cuántas unidades
 * toma cada una, sin contar dos veces las mismas. Las de elección completa van
 * antes que las viejas. Primero se respeta lo ya reservado, después lo que
 * falta sin producir y por último lo que sobre.
 */
export function allocateOrderStock(
  store: StoreService,
  order: Order,
): number[] {
  const context = variantContext(store);
  const pools = new Map<
    string,
    { options: OptionRef[]; available: number }[]
  >();
  const poolOf = (product: Product) => {
    let pool = pools.get(product.id);
    if (!pool) {
      // Lo reservado por otros pedidos ya queda afuera.
      pool = buildProductVariantAvailability(store, product.id, order.id)?.map(
        ({ options, available }) => ({ options, available }),
      ) ?? [
        {
          options: [],
          available: buildProductStockOverview(store, product.id, {
            excludeOrderId: order.id,
          }).available,
        },
      ];
      pools.set(product.id, pool);
    }
    return pool;
  };

  const taken = order.items.map(() => 0);
  const lines = order.items
    .flatMap((item, index) => {
      const product = item.productId
        ? store.getProductById(item.productId)
        : undefined;
      if (!product) return [];
      return [
        {
          item,
          index,
          product,
          pending: Math.max(item.quantity - (item.deliveredQuantity ?? 0), 0),
          complete: isCompleteSelection(product, item.characteristics, context),
        },
      ];
    })
    .sort((a, b) => Number(b.complete) - Number(a.complete));

  const claim = (line: (typeof lines)[number], upTo: number) => {
    for (const row of poolOf(line.product)) {
      if (!matchesSelection(row.options, line.item.characteristics)) continue;
      const take = Math.min(upTo - taken[line.index], row.available);
      if (take <= 0) continue;
      row.available -= take;
      taken[line.index] += take;
    }
  };

  for (const line of lines) {
    claim(line, Math.min(line.item.reservedQuantity ?? 0, line.pending));
  }
  for (const line of lines) {
    const produced = Math.max(
      (line.item.producedQuantity ?? 0) -
        (line.item.deliveredFromProductionQuantity ?? 0),
      0,
    );
    claim(line, line.pending - produced);
  }
  for (const line of lines) claim(line, line.pending);
  return taken;
}

/** Cuántas unidades completas se pueden armar con el stock disponible de las piezas. */
export function computeAssemblableUnits(
  store: StoreService,
  productId: string,
  visiting: Set<string> = new Set(),
): number {
  if (visiting.has(productId)) {
    return 0;
  }

  const product = store.getProductById(productId);
  if (!product) {
    return 0;
  }

  const catalog = store.products.map((entry) => ({
    id: entry.id,
    name: entry.name,
  }));
  const components = normalizeProductComponents(
    product.components ?? [],
    catalog,
  );

  if (!productUsesPieceAssembly(product) || components.length === 0) {
    return 0;
  }

  visiting.add(productId);
  let limit = Number.POSITIVE_INFINITY;

  for (const component of components) {
    const partOverview = buildProductStockOverview(store, component.productId);
    const required = Math.max(1, Math.trunc(Number(component.quantity) || 1));
    const possible = Math.floor(partOverview.available / required);
    limit = Math.min(limit, possible);
  }

  visiting.delete(productId);
  return Number.isFinite(limit) ? Math.max(0, limit) : 0;
}

export function resolveProductPhysicalStock(
  store: StoreService,
  productId: string,
): number {
  const product = store.getProductById(productId);
  const finished = Math.max(0, Math.trunc(product?.stock ?? 0));

  if (!product) {
    return 0;
  }

  const catalog = store.products.map((entry) => ({
    id: entry.id,
    name: entry.name,
  }));
  const components = normalizeProductComponents(
    product.components ?? [],
    catalog,
  );

  if (!productUsesPieceAssembly(product) || components.length === 0) {
    return finished;
  }

  // Terminadas + armables con las piezas: misma fuente para tarjeta y detalle.
  return finished + computeAssemblableUnits(store, productId);
}

export function buildProductStockOverview(
  store: StoreService,
  productId: string,
  options?: { excludeOrderId?: string; selection?: OptionRef[] },
): ProductStockOverview {
  if (options?.selection?.length) {
    const rows = buildProductVariantAvailability(
      store,
      productId,
      options.excludeOrderId,
    )?.filter((row) => matchesSelection(row.options, options.selection));
    if (rows?.length) {
      return rows.reduce(
        (total, row) => ({
          physical: total.physical + row.physical,
          reserved: total.reserved + row.reserved,
          available: total.available + row.available,
        }),
        { physical: 0, reserved: 0, available: 0 },
      );
    }
  }
  const physical = resolveProductPhysicalStock(store, productId);
  const reserved = getTotalReservedForProduct(
    store,
    productId,
    options?.excludeOrderId,
  );
  const available = Math.max(physical - reserved, 0);

  return { physical, reserved, available };
}
