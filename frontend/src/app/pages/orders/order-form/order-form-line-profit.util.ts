import { OrderLineDraft, Product } from '../../../core/models';
import { LineProfitInput } from '../../../shared/utils/line-profit.util';
import {
  isDesignService,
  isThirdPartyService,
} from '../../../shared/utils/service-type.util';

/**
 * Puente entre una línea del formulario y las fórmulas de §16.6
 * (`shared/utils/line-profit.util`). Lo usan la caja de cada línea y la tabla
 * del resumen, así los dos leen y escriben la misma línea.
 */

export const COST_PENDING_HINT = 'Falta completar costo';
export const COST_PENDING_NOTE =
  'Falta completar costo: la ganancia no se puede calcular completa.';

/**
 * La línea es de un producto traído de la tienda sin costo (§29.6) y nadie lo
 * cargó en la línea: ni el costo ni la ganancia se pueden mostrar.
 */
export function isLineCostPending(
  line: Pick<OrderLineDraft, 'productId'>,
  products: Product[],
  unitCost: number,
): boolean {
  if (!line.productId?.trim() || unitCost > 0) return false;
  return !!products.find((item) => item.id === line.productId)?.costPending;
}

/**
 * Línea en el formato de line-profit. `unitCost` es el costo unitario vigente
 * (en diseño/modelado, el del diseño completo) y `effectiveUnitPrice` el
 * precio que se cobra (lista o mayorista ya aplicado).
 */
export function toLineProfitInput(
  line: OrderLineDraft,
  unitCost: number,
  effectiveUnitPrice: number,
): LineProfitInput {
  const design = isDesignService(line.serviceType);
  return {
    serviceType: line.serviceType,
    quantity: Number(line.quantity) || 0,
    unitPrice:
      design && line.includesPrint
        ? Number(line.unitPrice) || 0
        : effectiveUnitPrice,
    unitCost,
    unitPriceManual: line.unitPriceManual,
    designUnitPrice: design ? effectiveUnitPrice : undefined,
    includesPrint: line.includesPrint,
    printUnitCost: line.printUnitCost,
    printUnitPrice: line.printUnitPrice,
    unitMarginBase: line.unitMarginBase,
  };
}

/**
 * Vuelca en la línea el precio ya recalculado (`next`): queda como precio
 * manual, sin lista (§16.4). Servicio de un tercero: mientras el costo esté
 * vacío o igual al precio anterior, copia el nuevo precio (§16.3).
 */
export function writeLineProfitToLine(
  line: OrderLineDraft,
  next: LineProfitInput,
): void {
  const design = isDesignService(line.serviceType);
  const price = Math.max(
    Number(design ? next.designUnitPrice : next.unitPrice) || 0,
    0,
  );
  if (isThirdPartyService(line.serviceType)) {
    const previousPrice = Number(line.unitPrice) || 0;
    const currentCost = Number(line.unitCost) || 0;
    if (price > 0 && (currentCost === 0 || currentCost === previousPrice)) {
      line.unitCost = price;
    }
  }
  line.listUnitPrice = undefined;
  if (design) {
    line.designUnitPrice = price;
    if (!line.includesPrint) line.unitPrice = price;
  } else {
    line.unitPrice = price;
  }
  line.unitPriceManual = price !== 0 ? true : undefined;
}
