/** Carrito de la feria: una línea por producto y elección (§31). */
import { LineCharacteristic, Product } from '../../../core/models';
import {
  selectionKey,
  selectionRefs,
  variantAvailable,
  variantSalePrice,
} from '../../../shared/utils/product-variants.util';
import { saleStockKey } from '../../../shared/utils/sale-variant-stock.util';
import { productStockOverview } from '../../../shared/utils/stock.helpers';

export interface FairCartLine {
  key: string;
  productId: string;
  characteristics?: LineCharacteristic[];
  quantity: number;
}

export function fairLineKey(
  productId: string,
  characteristics?: LineCharacteristic[],
): string {
  return `${productId}|${selectionKey(characteristics)}`;
}

export function addFairLine(
  cart: readonly FairCartLine[],
  productId: string,
  characteristics?: LineCharacteristic[],
): FairCartLine[] {
  const key = fairLineKey(productId, characteristics);
  return cart.some((line) => line.key === key)
    ? cart.map((line) =>
        line.key === key ? { ...line, quantity: line.quantity + 1 } : line,
      )
    : [...cart, { key, productId, characteristics, quantity: 1 }];
}

export function subtractFairLine(
  cart: readonly FairCartLine[],
  key: string,
): FairCartLine[] {
  return cart
    .map((line) =>
      line.key === key ? { ...line, quantity: line.quantity - 1 } : line,
    )
    .filter((line) => line.quantity > 0);
}

/**
 * Cuántas más se pueden sumar de lo elegido. `sold` es lo cobrado que el
 * servidor todavía no reflejó, por clave de stock.
 */
export function fairRemaining(
  product: Product,
  characteristics: LineCharacteristic[],
  products: Product[],
  cart: readonly FairCartLine[],
  sold: Readonly<Record<string, number>>,
): number {
  const key = saleStockKey(product, {
    productId: product.id,
    characteristics,
  });
  const separates = !!product.characteristics?.some((e) => e.separatesStock);
  const stock = separates
    ? variantAvailable(product, characteristics)
    : productStockOverview(product, product.stockOverview, products).available;
  const inCart = cart
    .filter((line) => saleStockKey(product, line) === key)
    .reduce((sum, line) => sum + line.quantity, 0);
  return Math.max(0, stock - inCart - (sold[key] ?? 0));
}

export function fairSaleItems(
  cart: readonly FairCartLine[],
  products: readonly Product[],
) {
  return cart.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    return product
      ? [
          {
            productId: line.productId,
            quantity: line.quantity,
            unitPrice: variantSalePrice(product, line.characteristics),
            characteristics: selectionRefs(line.characteristics),
          },
        ]
      : [];
  });
}
