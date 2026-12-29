import { OrderStatus } from '../common/enums';
import {
  Order,
  OrderPriceHistoryEntry,
  OrderPriceNotice,
} from '../common/interfaces';
import { appendOrderPriceHistory } from './order-price-history.util';
import { lineDisplayName } from '../products/product-variants.util';

export type { OrderPriceNotice };

/**
 * Precio de lista acordado de la línea. En pedidos mayoristas `unitPrice` es lo
 * que se cobra y el de lista queda en `listUnitPrice`; el catálogo siempre es de
 * lista, así que las comparaciones contra el catálogo usan este valor (§10).
 */
export function orderLineListPrice(item: {
  unitPrice: number;
  listUnitPrice?: number;
}): number {
  return item.listUnitPrice ?? item.unitPrice;
}

export function listOrderPriceNotices(
  order: Order,
  currentPrice: (
    productId: string,
    item: Order['items'][number],
  ) => number | undefined,
): OrderPriceNotice[] {
  if (order.status === OrderStatus.CANCELADO) return [];

  const notices: OrderPriceNotice[] = [];
  order.items.forEach((item, itemIndex) => {
    if (!item.productId || item.unitPriceManual === true) return;
    const current = currentPrice(item.productId, item);
    const agreed = orderLineListPrice(item);
    if (current === undefined || current === agreed) return;
    if (isLinePriceKept(order, itemIndex, agreed, current)) return;
    notices.push({
      itemIndex,
      productId: item.productId,
      productName: lineDisplayName(item),
      agreedUnitPrice: agreed,
      currentUnitPrice: current,
    });
  });
  return notices;
}

export function hasRecordedPricePair(
  order: Order,
  itemIndex: number,
  previousUnitPrice: number,
  newUnitPrice: number,
): boolean {
  return (order.priceHistory ?? []).some(
    (entry) =>
      entry.itemIndex === itemIndex &&
      entry.previousUnitPrice === previousUnitPrice &&
      entry.newUnitPrice === newUnitPrice,
  );
}

export function rememberKeptLinePrice(
  order: Order,
  itemIndex: number,
  agreedUnitPrice: number,
  currentUnitPrice: number,
  productId: string,
  productName: string,
): boolean {
  const history = order.priceHistory ?? [];
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const entry = history[index];
    if (entry.itemIndex !== itemIndex) continue;
    if (
      entry.previousUnitPrice !== agreedUnitPrice ||
      entry.newUnitPrice !== currentUnitPrice
    ) {
      continue;
    }
    if (entry.kept) return false;
    entry.kept = true;
    return true;
  }

  appendOrderPriceHistory(order, {
    trigger: 'product_update',
    itemIndex,
    productId,
    productName,
    previousUnitPrice: agreedUnitPrice,
    newUnitPrice: currentUnitPrice,
    previousOrderTotal: order.total,
    newOrderTotal: order.total,
    kept: true,
  });
  return true;
}

function isLinePriceKept(
  order: Order,
  itemIndex: number,
  agreedUnitPrice: number,
  currentUnitPrice: number,
): boolean {
  const history = order.priceHistory ?? [];
  let match: OrderPriceHistoryEntry | undefined;
  for (const entry of history) {
    if (entry.itemIndex !== itemIndex) continue;
    if (
      entry.previousUnitPrice === agreedUnitPrice &&
      entry.newUnitPrice === currentUnitPrice
    ) {
      match = entry;
    }
  }
  return match?.kept === true;
}
