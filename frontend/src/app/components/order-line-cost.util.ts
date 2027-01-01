import {
  CostBreakdown,
  GeneralSettings,
  ImpresoWithCost,
  OrderLineDraft,
  Product,
  ProductType,
  ResinType,
  ServiceProfitMargins,
  Supply,
} from '../core/models';
import {
  ProductCostCalculationService,
  ResinCostParts,
} from '../core/services/product-cost-calculation.service';
import { totalEstampadoPressMinutes } from '../shared/utils/estampado.helpers';
import {
  estampadoMargin,
  estampadoProcessBreakdown,
  isEstampadoLine,
  isEstampadoQuoteConfigured,
} from '../shared/utils/order-estampado-quote.util';
import {
  FdmQuoteSpecs,
  fdmProcessBreakdown,
  impresion3DMargin,
  isResinQuoteLine,
} from '../shared/utils/order-fdm-quote.util';
import {
  productUsesPieceAssembly,
  resolveProductUnitCost,
} from '../shared/utils/product.helpers';
import { variantUnitCost } from '../shared/utils/product-variants.util';
import { supplyErrorFromValue } from '../shared/utils/supply-line-value.util';
import {
  resolveOrderQuoteCureMinutes,
  resolveOrderQuoteWashMinutes,
} from './order-quote-composition.util';

/**
 * Costo de una línea de pedido o presupuesto. Único lugar que arma el cálculo:
 * la línea, sus composiciones y el formulario leen de acá (§16.1.1).
 */
export interface OrderLineCostContext {
  calculator: ProductCostCalculationService;
  settings: GeneralSettings | null | undefined;
  supplies: Supply[];
  impresos?: ImpresoWithCost[];
}

export interface OrderQuoteEstampadoCosts {
  prints: number;
  supplies: number;
  press: number;
  labor: number;
  /** Error del proceso más el de los insumos. */
  errorMargin: number;
  /** Error del proceso solo (sin el de los insumos). */
  processError: number;
  pressMinutes: number;
  energy: number;
  machine: number;
}

type LineProduct = Product | null | undefined;

/** Tipo de resina: manda el del producto; si no tiene, el de la línea. */
export function resolveLineResinType(
  line: OrderLineDraft,
  product: LineProduct,
): ResinType | string | undefined {
  return product && 'resinType' in product && product.resinType
    ? product.resinType
    : line.resinType;
}

/**
 * Impresora preferida; `null` = «Cualquiera». `chosenId` es la elegida en el
 * formulario de producto, que todavía no está guardada.
 */
export function resolveLinePreferredPrinterId(
  product: LineProduct,
  chosenId?: string | null,
): string | null {
  return (
    chosenId?.trim() ||
    (product &&
      'preferredPrinterId' in product &&
      product.preferredPrinterId?.trim()) ||
    null
  );
}

/**
 * Gramos de purga por unidad: los de la línea o los del producto. Un producto
 * armado con piezas no purga: el gasto de cada pieza ya está en su costo.
 */
export function resolveLinePurgeGrams(
  line: OrderLineDraft,
  product: LineProduct,
): number {
  if (line.purgeGrams != null) {
    return Math.max(0, Number(line.purgeGrams) || 0);
  }
  if (
    !product ||
    !('purgeGrams' in product) ||
    productUsesPieceAssembly(product)
  ) {
    return 0;
  }
  return Math.max(0, Number(product.purgeGrams) || 0);
}

/** Datos de costeo 3D de la línea, según sea filamento o resina. */
export function orderLine3dSpecs(
  line: OrderLineDraft,
  product: LineProduct,
  chosenPrinterId?: string | null,
): FdmQuoteSpecs {
  if (!isResinQuoteLine(line, product ?? undefined)) {
    return {
      productType: ProductType.FDM,
      purgeGrams: resolveLinePurgeGrams(line, product),
      preferredPrinterId: resolveLinePreferredPrinterId(
        product,
        chosenPrinterId,
      ),
    };
  }
  return {
    productType: ProductType.RESINA,
    // N1: la marca cuenta solo en resina de catálogo; FDM va por promedio.
    brand: product && 'brand' in product ? product.brand : undefined,
    resinType: resolveLineResinType(line, product),
    washMinutes: resolveOrderQuoteWashMinutes(line, product),
    cureMinutes: resolveOrderQuoteCureMinutes(line, product),
  };
}

/** Costo del proceso 3D (filamento o resina); `null` si faltan datos. */
export function orderLine3dBreakdown(
  line: OrderLineDraft,
  product: LineProduct,
  context: OrderLineCostContext,
  chosenPrinterId?: string | null,
): CostBreakdown | null {
  if (!context.settings) return null;
  return fdmProcessBreakdown(
    line,
    orderLine3dSpecs(line, product, chosenPrinterId),
    context.calculator,
    context.settings,
    context.supplies,
  );
}

/** Partes del costo de una línea de resina; `null` si no es resina o falta el tipo. */
export function orderLineResinParts(
  line: OrderLineDraft,
  product: LineProduct,
  context: OrderLineCostContext,
): ResinCostParts | null {
  const specs = orderLine3dSpecs(line, product);
  if (
    !context.settings ||
    specs.productType !== ProductType.RESINA ||
    !specs.resinType
  ) {
    return null;
  }
  return context.calculator.buildResinCostParts(
    {
      type: ProductType.RESINA,
      grams: Number(line.grams) || 0,
      printTimeHours: Number(line.printTimeHours) || 0,
      workTimeHours: Number(line.workTimeHours) || 0,
      brand: specs.brand,
      resinType: specs.resinType,
      washMinutes: specs.washMinutes,
      cureMinutes: specs.cureMinutes,
    },
    { settings: context.settings, supplies: context.supplies },
  );
}

/**
 * % de margen del proceso de la línea: el elegido en el formulario de producto,
 * el guardado en el producto (§16.6) o el del área. `null` sin Ajustes.
 */
export function orderLineProcessMargin(
  line: OrderLineDraft,
  product: LineProduct,
  margins: ServiceProfitMargins | null | undefined,
  chosenPercent?: number | null,
): number | null {
  const saved = chosenPercent ?? product?.processMarginPercent;
  if (typeof saved === 'number' && Number.isFinite(saved)) return saved;
  if (!margins) return null;
  return isEstampadoLine(line.serviceType)
    ? estampadoMargin(margins)
    : impresion3DMargin(margins);
}

/** Mano de obra de la línea, por unidad. */
export function orderLineLaborCost(
  line: OrderLineDraft,
  settings: GeneralSettings | null | undefined,
): number {
  return Math.round(
    (Number(line.workTimeHours) || 0) *
      (Number(settings?.laborCostPerHour) || 0),
  );
}

/** Desglose de una línea de estampado: impresos, insumos, plancha, mano de obra y error. */
export function orderLineEstampadoCosts(
  line: OrderLineDraft,
  context: OrderLineCostContext,
): OrderQuoteEstampadoCosts {
  const { settings, calculator } = context;
  const pressMinutes = totalEstampadoPressMinutes(line.estampadoPressCycles);
  if (!settings) {
    return {
      prints: 0,
      supplies: 0,
      press: 0,
      labor: 0,
      errorMargin: 0,
      processError: 0,
      pressMinutes,
      energy: 0,
      machine: 0,
    };
  }
  const process = estampadoProcessBreakdown(
    line,
    calculator,
    settings,
    context.supplies,
    context.impresos,
  );
  const supplies = calculator.supplyLinesValue(
    line.estampadoSupplies,
    context.supplies,
  );
  return {
    prints: process.materialCost,
    supplies,
    press: process.energyCost + process.machineCost,
    labor: process.laborCost,
    errorMargin:
      process.errorMarginCost +
      supplyErrorFromValue(supplies, settings.errorMarginPercent),
    processError: process.errorMarginCost,
    pressMinutes,
    energy: process.energyCost,
    machine: process.machineCost,
  };
}

/** Costo unitario del producto de catálogo de la línea. */
export function orderLineProductUnitCost(
  line: OrderLineDraft,
  products: Product[],
  context: OrderLineCostContext,
): number {
  const product = products.find((item) => item.id === line.productId);
  const cost = resolveProductUnitCost(product, products, new Set(), {
    laborCostPerHour: context.settings?.laborCostPerHour,
    supplyUnitPrice: (id) =>
      Number(context.supplies.find((item) => item.id === id)?.unitPrice) || 0,
    errorMarginPercent: context.settings?.errorMarginPercent,
  });
  return product && cost > 0
    ? variantUnitCost({ ...product, cost }, line.characteristics)
    : cost;
}

/** Costo unitario de la línea: el guardado, el del desglose o el del producto. */
export function orderLineUnitCost(
  line: OrderLineDraft,
  products: Product[],
  context: OrderLineCostContext,
): number {
  // B3: si el desglose de estampado suma > 0 pero unitCost quedó en 0
  // (sync temprano sin insumos/impresos), mostrar la suma del desglose.
  if (isEstampadoLine(line.serviceType) && isEstampadoQuoteConfigured(line)) {
    if (line.unitCost != null && line.unitCost > 0) {
      return line.unitCost;
    }
    const est = orderLineEstampadoCosts(line, context);
    const fromBreakdown =
      est.prints + est.supplies + est.press + est.labor + est.errorMargin;
    if (fromBreakdown > 0) return fromBreakdown;
  }
  if (line.unitCost != null && line.unitCost >= 0) {
    return line.unitCost;
  }
  return orderLineProductUnitCost(line, products, context);
}
