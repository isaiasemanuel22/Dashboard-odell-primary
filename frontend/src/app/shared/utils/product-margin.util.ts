/**
 * Markup sobre el COSTO: (precio − costo) ÷ costo × 100.
 * Misma fórmula que `backend/src/products/product-margin.util.ts`.
 * El costo ya no incluye mano de obra: la mano de obra se cobra y queda en
 * la ganancia (§16.1.1, 2026-12-13).
 * Null si el costo no es usable.
 */
export function markupPercentOnCost(
  price: number,
  cost: number,
): number | null {
  const safeCost = Number(cost);
  if (!Number.isFinite(safeCost) || safeCost <= 0) {
    return null;
  }
  const safePrice = Number(price);
  if (!Number.isFinite(safePrice)) {
    return null;
  }
  return ((safePrice - safeCost) / safeCost) * 100;
}

/** Porcentaje entero para mostrar en UI. */
export function markupPercentOnCostRounded(
  price: number,
  cost: number,
): number | null {
  const raw = markupPercentOnCost(price, cost);
  return raw == null ? null : Math.round(raw);
}

export function hasFixedCatalogPrice(
  product: { suggestedPrice?: number | null } | null | undefined,
): boolean {
  return product?.suggestedPrice != null && Number(product.suggestedPrice) > 0;
}

/**
 * Criterio único de «Precio fijo» (decisión 2026-12-07, §16): el producto es
 * fijo solo si se guardó marcado como «Precio fijo» (`suggestedPrice` > 0).
 * Un precio guardado distinto del calculado, sin la marca, es un precio
 * desactualizado, no un fijo. Listado, detalle y formulario usan este helper.
 */
export function isFixedPriceProduct(
  product: { suggestedPrice?: number | null } | null | undefined,
): boolean {
  return hasFixedCatalogPrice(product);
}

/**
 * Margen del proceso (§16.1.1, «Márgenes que se muestran»):
 * (precio del proceso − costo del proceso) ÷ costo del proceso × 100.
 * Precio del proceso = precio de venta − `nonProcessPrice` (mano de obra +
 * precio de insumos + precio de packaging). Costo 0 → null.
 * Misma fórmula que `backend/src/products/product-margin.util.ts`.
 */
export function processMarginPercent(
  salePrice: number,
  processCost: number,
  nonProcessPrice: number,
): number | null {
  const cost = Number(processCost);
  const price = Number(salePrice) - (Number(nonProcessPrice) || 0);
  if (!Number.isFinite(cost) || cost <= 0 || !Number.isFinite(price)) {
    return null;
  }
  return ((price - cost) / cost) * 100;
}

export function processMarginPercentRounded(
  salePrice: number,
  processCost: number,
  nonProcessPrice: number,
): number | null {
  const raw = processMarginPercent(salePrice, processCost, nonProcessPrice);
  return raw == null ? null : Math.round(raw);
}

/**
 * Margen total: (precio de venta − costo total) ÷ costo total × 100.
 * El costo total incluye insumos y packaging, no la mano de obra (§16.1.1,
 * 2026-12-13): la mano de obra queda en la ganancia.
 */
export function totalMarginPercent(
  salePrice: number,
  totalCost: number,
): number | null {
  const cost = Number(totalCost);
  const price = Number(salePrice);
  if (!Number.isFinite(cost) || cost <= 0 || !Number.isFinite(price)) {
    return null;
  }
  return ((price - cost) / cost) * 100;
}

export function totalMarginPercentRounded(
  salePrice: number,
  totalCost: number,
): number | null {
  const raw = totalMarginPercent(salePrice, totalCost);
  return raw == null ? null : Math.round(raw);
}

/**
 * Margen del proceso de un producto del catálogo (el backend manda
 * `processCost` y `nonProcessPrice`). Sin esos datos (producto recién
 * guardado, aún sin recargar) cae al margen sobre el costo total.
 */
export function productProcessMarginRounded(
  product: {
    cost: number;
    processCost?: number;
    nonProcessPrice?: number;
  },
  salePrice: number,
): number | null {
  if (product.processCost == null) {
    return markupPercentOnCostRounded(salePrice, product.cost);
  }
  return processMarginPercentRounded(
    salePrice,
    product.processCost,
    product.nonProcessPrice ?? 0,
  );
}
