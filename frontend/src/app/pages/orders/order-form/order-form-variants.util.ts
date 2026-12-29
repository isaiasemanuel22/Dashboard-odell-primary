import {
  Characteristic,
  OptionRef,
  OrderItem,
  OrderLineDraft,
  Product,
} from '../../../core/models';
import {
  hasVariants,
  missingSelection,
  selectionKey,
  variantAvailable,
} from '../../../shared/utils/product-variants.util';
import {
  SupplyCatalog,
  SupplyNotice,
  SupplyNoticeLine,
  supplyNotices,
} from '../../../shared/utils/variant-supply.util';
import { productStockOverview } from '../../../shared/utils/stock.helpers';
import { pluralize } from '../../../shared/utils/order.helpers';
import { joinWithAnd } from '../../products/product-form/sections/product-form-characteristics/product-form-characteristics.util';

export interface LineVariantStatus {
  stock: string | null;
  notice: SupplyNotice | null;
}

/** Lo que falta elegir en la línea (nada en una línea vieja guardada sin elección). */
export function lineVariantMissing(
  line: OrderLineDraft,
  product: Product | undefined,
  catalog: readonly Characteristic[],
): string[] {
  if (!product || !hasVariants(product) || line.characteristicsOptional) {
    return [];
  }
  return missingSelection(product, line.characteristics ?? [], catalog);
}

/** «talle de la línea 2», para el pie del formulario. */
export function variantMissingReasons(
  lines: readonly OrderLineDraft[],
  products: readonly Product[],
  catalog: readonly Characteristic[],
): string[] {
  return lines.flatMap((line, index) =>
    lineVariantMissing(
      line,
      products.find((p) => p.id === line.productId),
      catalog,
    ).map((name) => `${name.toLowerCase()} de la línea ${index + 1}`),
  );
}

/** Opciones que separan stock dentro de una elección. */
function stockRefs(
  product: Product,
  selection: readonly OptionRef[] | undefined,
): OptionRef[] {
  const separating = new Set(
    (product.characteristics ?? [])
      .filter((entry) => entry.separatesStock)
      .map((entry) => entry.characteristicId),
  );
  return (selection ?? []).filter((ref) =>
    separating.has(ref.characteristicId),
  );
}

/**
 * Stock terminado y aviso de insumos de cada línea con características.
 * Las líneas que comparten stock o insumo se descuentan en orden.
 */
export function orderLineVariantStatuses(
  lines: readonly OrderLineDraft[],
  products: Product[],
  catalog: SupplyCatalog,
  /** Ítems del pedido en edición: lo que ya reservó cuenta como disponible. */
  ownItems: readonly OrderItem[] = [],
): (LineVariantStatus | null)[] {
  const takenStock = new Map<string, number>();
  const stocks: (string | null)[] = [];
  const supplyLines = lines.map((line, index): SupplyNoticeLine | null => {
    stocks[index] = null;
    const product = products.find((p) => p.id === line.productId);
    if (!product || !hasVariants(product)) return null;
    const selection = line.characteristics ?? [];
    const missing = missingSelection(
      product,
      selection,
      catalog.characteristics,
    );
    if (missing.length) {
      stocks[index] =
        `Elegí ${joinWithAnd(missing).toLowerCase()} para ver el stock`;
      return null;
    }
    const refs = stockRefs(product, selection);
    const key = `${product.id}|${selectionKey(refs)}`;
    const own = ownItems
      .filter(
        (item) =>
          item.productId === product.id &&
          selectionKey(stockRefs(product, item.characteristics)) ===
            selectionKey(refs),
      )
      .reduce((sum, item) => sum + (Number(item.reservedQuantity) || 0), 0);
    const separates = (product.characteristics ?? []).some(
      (entry) => entry.separatesStock,
    );
    const base = separates
      ? variantAvailable(product, selection)
      : productStockOverview(product, product.stockOverview, products)
          .available;
    const available = Math.max(0, base + own - (takenStock.get(key) ?? 0));
    const quantity = Math.max(0, Math.trunc(Number(line.quantity) || 0));
    const fromStock = Math.min(quantity, available);
    takenStock.set(key, (takenStock.get(key) ?? 0) + fromStock);
    const toProduce = quantity - fromStock;
    stocks[index] = !toProduce
      ? `En stock: ${pluralize(available, 'disponible', 'disponibles')}`
      : available
        ? `Disponible ${available}: faltan ${toProduce} por producir.`
        : 'Sin stock disponible: se va a producir.';
    const recipe = line.estampadoSupplies?.length
      ? line.estampadoSupplies
      : 'supplies' in product
        ? (product.supplies ?? [])
        : [];
    return { toProduce, selection, recipe };
  });
  const notices = supplyNotices(supplyLines, catalog);
  return lines.map((line, index) => {
    const product = products.find((p) => p.id === line.productId);
    return product && hasVariants(product)
      ? { stock: stocks[index], notice: notices[index] }
      : null;
  });
}
