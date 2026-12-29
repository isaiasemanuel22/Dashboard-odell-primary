/** Stock de cada línea de una venta según lo elegido (§31). */
import { OptionRef, Product, ProductStockOverview } from '../../core/models';
import { selectionKey, variantAvailable } from './product-variants.util';
import {
  availableStockForSaleEdit,
  productStockOverview,
} from './stock.helpers';

interface SaleLineRef {
  productId?: string;
  quantity: number;
  characteristics?: readonly OptionRef[];
}

/** Qué líneas comparten stock: el producto y las opciones que lo separan. */
export function saleStockKey(
  product: Pick<Product, 'characteristics'> | undefined,
  line: Pick<SaleLineRef, 'productId' | 'characteristics'>,
): string {
  const separating = new Set(
    (product?.characteristics ?? [])
      .filter((entry) => entry.separatesStock)
      .map((entry) => entry.characteristicId),
  );
  const refs = (line.characteristics ?? []).filter((ref) =>
    separating.has(ref.characteristicId),
  );
  return `${line.productId ?? ''}|${selectionKey(refs)}`;
}

/**
 * Cuánto puede llevar esta línea: el disponible de lo elegido, más lo que la
 * venta en edición ya descontó, menos las otras líneas que usan el mismo stock.
 */
export function saleLineStock(input: {
  line: SaleLineRef;
  product: Product | undefined;
  products: Product[];
  overview?: ProductStockOverview;
  cart: readonly SaleLineRef[];
  sale?: { items: readonly SaleLineRef[] } | null;
}): number {
  const { line, product, products, overview, cart, sale } = input;
  const key = saleStockKey(product, line);
  const separates = !!product?.characteristics?.some((e) => e.separatesStock);
  const current = !product
    ? Math.max(0, Math.trunc(Number(overview?.available) || 0))
    : separates
      ? variantAvailable(product, line.characteristics ?? [])
      : productStockOverview(product, overview, products).available;
  const committed = (sale?.items ?? [])
    .filter((item) => saleStockKey(product, item) === key)
    .reduce(
      (sum, item) => sum + Math.max(0, Math.trunc(item.quantity || 0)),
      0,
    );
  const others = cart
    .filter((item) => item !== line && saleStockKey(product, item) === key)
    .reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  return Math.max(0, availableStockForSaleEdit(current, committed) - others);
}
