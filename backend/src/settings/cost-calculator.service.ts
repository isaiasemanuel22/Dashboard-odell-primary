import { BadRequestException, Injectable } from '@nestjs/common';
import {
  FilamentType,
  PaperType,
  ProductType,
  ResinType,
  ServiceType,
  SupplyCategory,
} from '../common/enums';
import {
  CalculateCostDto,
  CostBreakdown,
  GeneralSettings,
  ImpresoCostPreview,
  PrintJob,
  Product,
  Product3D,
  ProductComponent,
  ProductPricingInput,
  ProductPricingResult,
} from '../common/interfaces';
import { StoreService } from '../store/store.service';
import { calculatePaperCostFromPricePerSqm } from '../common/paper-cost.util';
import {
  isAreaService,
  isDesignService,
  isSupplyOrderLine,
  isThirdPartyService,
} from '../common/service-type.util';
import {
  buildFdmCostInput,
  buildResinCostInput,
  isFdmQuoteConfigured,
  isResinQuoteConfigured,
} from '../orders/order-fdm-quote.util';
import {
  calcWashSupplyCost,
  calculateMachineOverhead,
  ensureMachineProfiles,
  getMachineProfilesForProductType,
  profileHourlyCost,
  selectPrintProfileForCost,
} from './machine-profile.util';
import { normalizeProfitMargins } from './profit-margins.util';
import {
  normalizeEstampadoPrints,
  normalizeEstampadoSupplies,
  resolvePrintDimensions,
  totalEstampadoPressMinutes,
} from '../products/estampado-product.util';
import {
  supplyCostFromValue,
  supplyErrorFromValue,
  supplyLinesValue,
} from '../products/supply-line-value.util';
import {
  hasValidFdmFilamentInput,
  resolveFdmFilaments,
} from '../products/fdm-product.util';
import { normalizeProductComponents } from '../products/product-component.util';
import { orderLineCost } from '../orders/order-pricing.util';
import {
  packagingPriceItems,
  pieceTotal,
  supplyPriceItems,
} from '../products/price-items.util';
import { productToPricingInput } from '../products/product-pricing-input.util';
import {
  salePriceForSelection,
  supplyPricingFor,
} from '../products/product-variants.util';
import { supplyPricing } from '../products/supply-pricing.util';
import { OptionRef, SupplyPricingEntry } from '../common/interfaces';
import { processMarginPercent } from '../products/product-margin.util';
import {
  calcFilamentCost,
  calcPurgeCost,
  calculateErrorMarginCost as errorMarginCost,
  calculateMaterialCost as materialCost,
  paperPricePerSqm,
} from './cost-material.calc';

@Injectable()
export class CostCalculatorService {
  constructor(private readonly store: StoreService) {}

  /**
   * Costo de una falla: material + luz + máquina (sin mano de obra ni margen
   * de error). El filamento sigue el mismo origen que materialRequirements.
   */
  calculateFailureCost(job: PrintJob, grams: number, hours: number): number {
    const settings = this.store.generalSettings;
    const filamentType = this.resolveFailureFilamentType(job);
    const material = Math.round(
      calcFilamentCost(
        filamentType,
        Number(grams) || 0,
        settings,
        this.store.supplies,
      ),
    );

    const productType = this.resolveFailureProductType(job);
    const profiles = ensureMachineProfiles(settings);
    const assigned = job.printerId
      ? profiles.find((profile) => profile.id === job.printerId)
      : undefined;
    const profile =
      assigned ?? selectPrintProfileForCost(settings, productType);
    if (!profile) {
      return material;
    }

    const overhead = profileHourlyCost(settings, profile, Number(hours) || 0);
    return Math.round(material + overhead.energyCost + overhead.machineCost);
  }

  private resolveFailureFilamentType(job: PrintJob): FilamentType | undefined {
    if (job.productId) {
      const product = this.store.getProductById(job.productId) as
        Product3D | undefined;
      if (product?.filaments?.length) {
        return product.filaments[0].filamentType;
      }
      if (product?.filamentType) return product.filamentType;
    }
    if (job.orderItemIndex >= 0 && job.orderId) {
      const item = this.store.getOrderById(job.orderId)?.items[
        job.orderItemIndex
      ];
      if (item?.filaments?.length) return item.filaments[0].filamentType;
      if (item?.filamentType) return item.filamentType;
    }
    return undefined;
  }

  private resolveFailureProductType(job: PrintJob): ProductType {
    if (job.productId) {
      const product = this.store.getProductById(job.productId);
      if (product?.type === ProductType.RESINA) return ProductType.RESINA;
      if (product?.type === ProductType.FDM) return ProductType.FDM;
    }
    return ProductType.FDM;
  }

  calculateCost(dto: CalculateCostDto): CostBreakdown {
    const settings = this.store.generalSettings;
    getMachineProfilesForProductType(settings, dto.type);

    const printTimeHours = Number(dto.printTimeHours) || 0;
    const workTimeHours = Number(dto.workTimeHours) || 0;
    const pressMinutes =
      dto.type === ProductType.ESTAMPADO
        ? totalEstampadoPressMinutes(dto.estampadoPressCycles, dto.pressMinutes)
        : Number(dto.pressMinutes) || 0;
    const materialCost = this.calculateMaterialCost(dto, settings);
    const purgeCost =
      dto.type === ProductType.FDM
        ? calcPurgeCost(dto.purgeGrams, dto, settings, this.store.supplies)
        : 0;
    const overhead = calculateMachineOverhead(
      settings,
      dto.type,
      {
        printTimeHours,
        washMinutes: dto.washMinutes,
        cureMinutes: dto.cureMinutes,
        pressMinutes,
      },
      dto.preferredPrinterId,
    );
    const laborCost = workTimeHours * settings.laborCostPerHour;
    // El alcohol de lavado es un insumo: queda fuera del margen de error.
    const washSupplyCost =
      dto.type === ProductType.RESINA
        ? calcWashSupplyCost(settings, this.store.supplies, dto.type)
        : 0;
    const errorMarginCost = this.calculateErrorMarginCost(
      Math.max(0, materialCost - washSupplyCost),
      overhead.energyCost,
      overhead.machineCost,
      settings,
      purgeCost,
    );

    const totalCost = Math.round(
      materialCost +
        purgeCost +
        overhead.energyCost +
        overhead.machineCost +
        errorMarginCost +
        laborCost,
    );

    return {
      materialCost: Math.round(materialCost),
      purgeCost: Math.round(purgeCost),
      energyCost: overhead.energyCost,
      machineCost: overhead.machineCost,
      errorMarginCost,
      laborCost: Math.round(laborCost),
      totalCost,
    };
  }

  calculateImpresoPaperCost(
    paperType: PaperType,
    widthCm: number,
    heightCm: number,
  ): ImpresoCostPreview {
    if (widthCm <= 0 || heightCm <= 0) {
      return { areaSqm: 0, paperCost: 0 };
    }

    const areaSqm = (widthCm * heightCm) / 10000;
    const pricePerSqm = this.getPaperPricePerSqm(paperType);
    const paperCost = calculatePaperCostFromPricePerSqm(
      pricePerSqm,
      widthCm,
      heightCm,
    );

    return {
      areaSqm: Math.round(areaSqm * 10000) / 10000,
      paperCost,
    };
  }

  sumComponentsCost(
    components: ProductComponent[],
    visiting: Set<string> = new Set(),
  ): number {
    return components.reduce((sum, item) => {
      const unitCost = this.resolveProductUnitCost(item.productId, visiting);
      return sum + unitCost * Number(item.quantity);
    }, 0);
  }

  /**
   * Costo vigente de una pieza: se recalcula con la calculadora actual y no
   * se lee el `cost` guardado (puede estar desactualizado).
   */
  resolveProductUnitCost(
    productId: string,
    visiting: Set<string> = new Set(),
    includePackaging = false,
  ): number {
    if (visiting.has(productId)) {
      return 0;
    }

    const product = this.store.getProductById(productId);
    if (!product) {
      throw new BadRequestException(
        `Producto pieza ${productId} no encontrado`,
      );
    }

    const components = normalizeProductComponents(
      product.components,
      this.store.products,
    );
    const usesPieceAssembly =
      product.type === ProductType.COMBO ||
      product.includesPieces === true ||
      components.length > 0;

    if (usesPieceAssembly && components.length > 0) {
      visiting.add(productId);
      try {
        return (
          this.calculateCompositeCost(
            components,
            product.assemblyTimeHours ?? 0,
            product.type,
            visiting,
          ).totalCost +
          supplyCostFromValue(
            this.supplyValue(this.productSupplies(product)),
            this.store.generalSettings.errorMarginPercent,
          ) +
          (includePackaging ? this.productPackagingValue(product) : 0)
        );
      } finally {
        visiting.delete(productId);
      }
    }

    try {
      const input = productToPricingInput(product, this.store.products);
      // Como pieza de un combo, el packaging propio no entra (§27.4).
      const cost = this.calculateProductPricing(
        includePackaging
          ? input
          : { ...input, packagingSupplies: [], sumPiecesPackaging: false },
      ).cost;
      if (Number.isFinite(cost) && cost >= 0) return cost;
    } catch {
      // Sin datos para recalcular: queda el costo guardado.
    }
    const stored = product.cost ?? 0;
    return includePackaging
      ? stored
      : Math.max(0, stored - this.supplyValue(product.packagingSupplies));
  }

  /**
   * Valor del packaging del producto (§27): el propio y, si está prendido
   * «Sumar el packaging de las piezas», el de cada pieza × cantidad.
   * Una pieza que es combo aporta solo su packaging propio (no recursivo).
   */
  productPackagingValue(
    product: Pick<Product, 'packagingSupplies' | 'sumPiecesPackaging'> & {
      components?: ProductComponent[];
    },
  ): number {
    return this.packagingValueOf({
      packagingSupplies: product.packagingSupplies,
      sumPiecesPackaging: product.sumPiecesPackaging,
      components: normalizeProductComponents(
        product.components,
        this.store.products,
      ),
    });
  }

  /** Precio del packaging del producto (propio con ajustes + el de las piezas si se suma). */
  private productPackagingPrice(
    product: Pick<Product, 'packagingSupplies' | 'sumPiecesPackaging'> & {
      components?: ProductComponent[];
    },
  ): number {
    const own = this.supplyValue(product.packagingSupplies);
    const total = this.productPackagingValue(product);
    return this.packagingPriceOf(product.packagingSupplies, total - own);
  }

  private packagingValueOf(input: {
    packagingSupplies?: ProductPricingInput['packagingSupplies'];
    sumPiecesPackaging?: boolean;
    components?: ProductComponent[];
  }): number {
    let value = this.supplyValue(input.packagingSupplies);
    if (input.sumPiecesPackaging === true) {
      for (const item of input.components ?? []) {
        const piece = this.store.getProductById(item.productId);
        if (!piece) continue;
        value +=
          this.supplyValue(piece.packagingSupplies) * Number(item.quantity);
      }
    }
    return value;
  }

  /** Suma de precios de LISTA de las piezas × cantidad (sin descuentos de pieza). */
  sumComponentsPrice(components: ProductComponent[]): number {
    return components.reduce((sum, item) => {
      const listPrice = this.resolveProductUnitPrice(item.productId);
      // % guardado de la pieza (§16.6): sobre su costo vigente sin packaging.
      const unitPrice =
        typeof item.marginPercent === 'number'
          ? pieceTotal(
              this.resolveProductUnitCost(item.productId),
              listPrice,
              item.marginPercent,
            )
          : listPrice;
      return sum + unitPrice * Number(item.quantity);
    }, 0);
  }

  resolveProductUnitPrice(
    productId: string,
    visiting: Set<string> = new Set(),
    includePackaging = false,
  ): number {
    if (visiting.has(productId)) {
      return 0;
    }

    const product = this.store.getProductById(productId);
    if (!product) {
      throw new BadRequestException(
        `Producto pieza ${productId} no encontrado`,
      );
    }

    const components = normalizeProductComponents(
      product.components,
      this.store.products,
    );
    const usesPieceAssembly =
      product.type === ProductType.COMBO ||
      product.includesPieces === true ||
      components.length > 0;

    // El precio guardado ya trae su packaging; como pieza se descuenta (§27.4).
    // Con precio fijo el fijo no trae packaging encima (§16.1.1): no se descuenta.
    const ownPackagingPrice =
      includePackaging || Number(product.suggestedPrice) > 0
        ? 0
        : this.packagingPriceOf(product.packagingSupplies);

    if (!usesPieceAssembly || components.length === 0) {
      return Math.max(0, (product.price ?? 0) - ownPackagingPrice);
    }

    // Combo anidado: cuenta su precio guardado, no la suma de sus piezas.
    if ((product.price ?? 0) > 0) {
      return Math.max(0, product.price - ownPackagingPrice);
    }

    visiting.add(productId);
    const partsPrice = components.reduce((sum, item) => {
      return (
        sum +
        this.resolveProductUnitPrice(item.productId, visiting) *
          Number(item.quantity)
      );
    }, 0);
    visiting.delete(productId);

    return (
      partsPrice +
      this.supplyPriceOf(this.productSupplies(product)) +
      (includePackaging ? this.productPackagingPrice(product) : 0)
    );
  }

  /** Insumos propios de un producto guardado (combo, 3D o estampado). */
  private productSupplies(
    product: Product,
  ): CalculateCostDto['estampadoSupplies'] {
    return (product as { supplies?: CalculateCostDto['estampadoSupplies'] })
      .supplies;
  }

  calculateCompositeCost(
    components: ProductComponent[],
    assemblyTimeHours: number,
    productType: ProductType = ProductType.FDM,
    visiting: Set<string> = new Set(),
  ): CostBreakdown {
    const partsCost = this.sumComponentsCost(components, visiting);
    const assemblyHours = Number(assemblyTimeHours) || 0;

    if (assemblyHours <= 0) {
      return {
        materialCost: partsCost,
        purgeCost: 0,
        energyCost: 0,
        machineCost: 0,
        errorMarginCost: 0,
        laborCost: 0,
        totalCost: partsCost,
      };
    }

    const laborBreakdown = this.calculateCost({
      type: productType,
      grams: 0,
      printTimeHours: 0,
      workTimeHours: assemblyHours,
    });

    return {
      materialCost: partsCost,
      purgeCost: 0,
      energyCost: 0,
      machineCost: 0,
      errorMarginCost: 0,
      laborCost: laborBreakdown.laborCost,
      totalCost: partsCost + laborBreakdown.laborCost,
    };
  }

  calculateProductPricing(input: ProductPricingInput): ProductPricingResult {
    const components = input.components ?? [];
    const hasComponents = components.length > 0;
    let breakdown: CostBreakdown | null = null;
    let cost: number;

    if (hasComponents) {
      breakdown = this.calculateCompositeCost(
        components,
        input.assemblyTimeHours ?? 0,
        input.type,
      );
      cost = breakdown.totalCost;
    } else if (
      input.type === ProductType.FDM ||
      input.type === ProductType.RESINA
    ) {
      const fdmFilaments =
        input.type === ProductType.FDM ? resolveFdmFilaments(input) : [];
      const hasFdmMaterial = hasValidFdmFilamentInput(fdmFilaments);
      const grams = Number(input.grams) || 0;
      if (
        hasFdmMaterial ||
        (input.type === ProductType.RESINA && grams > 0) ||
        (input.type === ProductType.FDM && grams > 0 && !fdmFilaments.length)
      ) {
        breakdown = this.calculateCost(this.toCalculateCostDto(input));
        cost = breakdown.totalCost;
      } else {
        cost = Number(input.cost) || 0;
      }
    } else if (input.type === ProductType.ESTAMPADO) {
      const workTimeHours = Number(input.workTimeHours) || 0;
      const totalPressMinutes = totalEstampadoPressMinutes(
        input.estampadoPressCycles,
        input.pressMinutes,
      );
      const hasPaperCost = this.hasEstampadoPaperCost(input);
      const hasSupplyCost = this.hasEstampadoSupplyCost(input);
      if (
        totalPressMinutes > 0 ||
        workTimeHours > 0 ||
        hasPaperCost ||
        hasSupplyCost
      ) {
        breakdown = this.calculateCost(this.toCalculateCostDto(input));
        cost = breakdown.totalCost;
      } else {
        cost = Number(input.cost) || 0;
      }
    } else {
      cost = Number(input.cost) || 0;
    }

    const supplyValue = this.supplyValue(input.estampadoSupplies);
    const errorMarginPercent =
      Number(this.store.generalSettings.errorMarginPercent) || 0;
    const supplyError = supplyErrorFromValue(supplyValue, errorMarginPercent);
    const packagingValue = this.packagingValueOf({
      packagingSupplies: input.packagingSupplies,
      sumPiecesPackaging: input.sumPiecesPackaging,
      components: hasComponents ? components : [],
    });
    const storedCost = Number(input.cost) || 0;
    // El costo guardado ya incluye insumos. No usarlo si hay que sumarlos de nuevo.
    if (
      cost <= 0 &&
      storedCost > 0 &&
      supplyValue <= 0 &&
      packagingValue <= 0
    ) {
      cost = storedCost;
      if (breakdown?.totalCost === 0) {
        breakdown = null;
      }
    }

    const processCost = cost;
    // Error del proceso (sin el de los insumos): va al precio sin el margen
    // del área (§16.1.1, 2026-12-11). Sin desglose (costo guardado) es 0.
    const processErrorCost = breakdown?.errorMarginCost ?? 0;
    // Valor del insumo + su margen de error (§16.3); el valor se muestra aparte.
    cost =
      processCost +
      supplyCostFromValue(supplyValue, errorMarginPercent) +
      packagingValue;
    if (breakdown && supplyError > 0) {
      breakdown = {
        ...breakdown,
        errorMarginCost: (breakdown.errorMarginCost ?? 0) + supplyError,
      };
    }
    const laborCost = breakdown?.laborCost ?? 0;
    const fixedPrice =
      input.suggestedPrice != null && Number(input.suggestedPrice) > 0;
    // Combo / armado de piezas: lista = suma de precios de lista de las piezas
    // + armado sin margen (§16.1.3). Con precio fijo manda el fijo.
    const partsPrice =
      hasComponents && !fixedPrice ? this.sumComponentsPrice(components) : 0;
    const supplyPrice = this.supplyPriceOf(input.estampadoSupplies);
    const packagingPrice = this.packagingPriceOf(
      input.packagingSupplies,
      packagingValue - this.supplyValue(input.packagingSupplies),
    );
    const processPrice =
      partsPrice > 0
        ? partsPrice + laborCost
        : this.resolveProductPrice(
            input,
            processCost,
            supplyValue <= 0 && packagingValue <= 0,
            laborCost,
            processErrorCost,
          );
    // Insumos: valor × 2 + error del insumo (sin el recargo sobre el error) (§16.3).
    // Precio fijo (todos los tipos): el fijo es la lista final, no se le suma
    // nada encima (insumos, packaging ni armado) (§16.1.1).
    // Packaging: costo × 1,25, sin margen de error ni × 2 (§27.2).
    const price = fixedPrice
      ? processPrice
      : processPrice + supplyPrice + packagingPrice;
    const profit = price - cost;
    const configuredMarginPercent = this.getMarginForProductType(input.type);
    // Ni la mano de obra ni el error del proceso llevan margen (§16.1.1).
    const marginProcessCost = Math.max(
      0,
      processCost - laborCost - processErrorCost,
    );
    const nonProcessPrice =
      laborCost + processErrorCost + supplyPrice + packagingPrice;

    return {
      cost,
      price,
      profit,
      // Margen del proceso: el del área o el % guardado del proceso
      // (2026-12-13). La ganancia real va en `profit`.
      marginPercent: Math.round(
        processMarginPercent(price, marginProcessCost, nonProcessPrice) ?? 0,
      ),
      configuredMarginPercent,
      breakdown,
      processCost: marginProcessCost,
      nonProcessPrice,
    };
  }

  resolveProductPrice(
    input: ProductPricingInput,
    cost = Number(input.cost) || 0,
    allowStoredPrice = true,
    laborCost = 0,
    errorCost = 0,
  ): number {
    if (input.suggestedPrice != null && Number(input.suggestedPrice) > 0) {
      return Number(input.suggestedPrice);
    }

    // % de ganancia guardado del proceso (§16.6); sin él, el margen del área.
    const savedMargin = input.processMarginPercent;
    const margin =
      typeof savedMargin === 'number' && Number.isFinite(savedMargin)
        ? savedMargin
        : this.getMarginForProductType(input.type);
    if (cost > 0) {
      return this.priceFromCostAndMargin(cost, margin, laborCost, errorCost);
    }

    if (!allowStoredPrice) return 0;
    return Number(input.price) || 0;
  }

  getMarginForService(service: ServiceType): number {
    const margins = normalizeProfitMargins(
      this.store.generalSettings.profitMargins,
    );
    if (!isAreaService(service)) return 0;
    return margins[service as keyof typeof margins] ?? 0;
  }

  getMarginForProductType(type: ProductType): number {
    switch (type) {
      case ProductType.FDM:
      case ProductType.RESINA:
        return this.getMarginForService(ServiceType.IMPRESION_3D);
      case ProductType.ESTAMPADO:
        return this.getMarginForService(ServiceType.ESTAMPADO);
      case ProductType.COMBO:
        return this.getMarginForService(ServiceType.IMPRESION_3D);
      default:
        return 0;
    }
  }

  /**
   * Precio = (costo sin mano de obra ni error) × (1 + margen) + error + mano de obra
   * (§16.1.1, 2026-12-11). `cost` es el costo total (incluye `laborCost` y
   * `errorCost`); ni la mano de obra ni el margen de error del proceso llevan
   * el margen del área.
   */
  priceFromCostAndMargin(
    cost: number,
    marginPercent: number,
    laborCost = 0,
    errorCost = 0,
  ): number {
    const markup = Math.min(Math.max(Number(marginPercent) || 0, 0), 999);
    const labor = Math.min(Math.max(Number(laborCost) || 0, 0), cost);
    const error = Math.min(Math.max(Number(errorCost) || 0, 0), cost - labor);
    if (markup === 0) {
      return Math.round(cost);
    }
    return Math.round(
      (cost - labor - error) * (1 + markup / 100) + error + labor,
    );
  }

  costFromPriceAndMargin(price: number, marginPercent: number): number {
    const markup = Math.min(Math.max(Number(marginPercent) || 0, 0), 999);
    if (price <= 0) return 0;
    if (markup === 0) return Math.round(price);
    return Math.round(price / (1 + markup / 100));
  }

  /**
   * Costo de un servicio de diseño/modelado según tarifa × horas (§16.2).
   * No se deduce del precio al cliente: con tarifa $0 el costo es $0.
   */
  resolveDesignUnitCost(
    unitPrice: number,
    serviceType: ServiceType = ServiceType.DISENO_GRAFICO,
    budgetedHours = 0,
  ): number {
    const settings = this.store.generalSettings;
    const rate =
      serviceType === ServiceType.MODELADO
        ? Number(settings.modelingRatePerHour) || 0
        : Number(settings.graphicDesignRatePerHour) || 0;
    const hours = Number(budgetedHours) || 0;
    if (rate > 0 && hours > 0) {
      return Math.round(rate * hours);
    }
    // Compat: sin tarifa ni horas, no inventar costo desde el precio.
    if (rate <= 0) {
      return 0;
    }
    const margins = normalizeProfitMargins(settings.profitMargins);
    const margin =
      serviceType === ServiceType.MODELADO
        ? margins.modelado
        : margins.diseno_grafico;
    return this.costFromPriceAndMargin(unitPrice, margin);
  }

  /** Diferencia de costo y precio de cada talle por su propio insumo (§31). */
  productSupplyPricing(product: Product): SupplyPricingEntry[] {
    const settings = this.store.generalSettings;
    return supplyPricing(
      {
        characteristics: product.characteristics,
        supplies: this.productSupplies(product),
        fixedPrice: Number(product.suggestedPrice) > 0,
      },
      {
        supplies: this.store.supplies,
        characteristics: this.store.characteristics,
        colors: settings.colors ?? [],
        errorMarginPercent: settings.errorMarginPercent,
      },
    );
  }

  /** Precio de venta de lo elegido: lista del talle − descuento del producto. */
  productSalePrice(product: Product, selection?: OptionRef[]): number {
    return salePriceForSelection(
      { ...product, supplyPricing: this.productSupplyPricing(product) },
      selection,
    );
  }

  resolveCatalogUnitPrice(productId: string, selection?: OptionRef[]): number {
    const product = this.store.getProductById(productId);
    if (!product) {
      throw new BadRequestException(`Producto ${productId} no encontrado`);
    }
    // Precio de venta: lista − descuento propio del producto (§16.1.2).
    return this.productSalePrice(product, selection);
  }

  resolveCatalogUnitCost(productId: string, selection?: OptionRef[]): number {
    try {
      const cost = this.resolveProductUnitCost(productId, new Set(), true);
      const product = this.store.getProductById(productId);
      if (!product || !selection?.length) return cost;
      const own = supplyPricingFor(
        this.productSupplyPricing(product),
        selection,
      );
      return Math.max(0, cost + own.cost);
    } catch {
      return 0;
    }
  }

  resolveFdmQuoteUnitCost(
    item: Parameters<typeof buildFdmCostInput>[0],
  ): number {
    if (!isFdmQuoteConfigured(item)) return 0;
    return this.calculateCost(buildFdmCostInput(item)).totalCost;
  }

  resolveResinQuoteUnitCost(
    item: Parameters<typeof buildResinCostInput>[0],
  ): number {
    if (!isResinQuoteConfigured(item)) return 0;
    return this.calculateCost(buildResinCostInput(item)).totalCost;
  }

  resolveOrderItemUnitCost(item: {
    productId?: string;
    characteristics?: OptionRef[];
    unitPrice: number;
    unitCost?: number;
    serviceType?: ServiceType;
    grams?: number;
    printTimeHours?: number;
    filamentType?: FilamentType;
    printProcess?: 'fdm' | 'resina';
    resinType?: ResinType | string;
    workTimeHours?: number;
    budgetedHours?: number;
    includesPrint?: boolean;
    printPaperType?: PaperType;
    printWidthCm?: number;
    printLengthCm?: number;
  }): number {
    // Snapshot persistido al cotizar: no recalcular con Ajustes actuales.
    if (item.serviceType && isThirdPartyService(item.serviceType)) {
      // Costo cargado a mano en la línea; sin cargar, 0.
      return item.unitCost != null && Number.isFinite(Number(item.unitCost))
        ? Math.max(0, Number(item.unitCost))
        : 0;
    }
    if (item.serviceType && isSupplyOrderLine(item.serviceType)) {
      const snapshot =
        item.unitCost != null && Number.isFinite(Number(item.unitCost))
          ? Number(item.unitCost)
          : Number(item.unitPrice) || 0;
      return Math.max(0, snapshot);
    }
    if (item.unitCost != null && Number.isFinite(Number(item.unitCost))) {
      return Math.max(0, Number(item.unitCost));
    }
    if (
      item.serviceType === ServiceType.IMPRESION_3D &&
      isResinQuoteConfigured(item)
    ) {
      return this.resolveResinQuoteUnitCost(item);
    }
    if (
      item.serviceType === ServiceType.IMPRESION_3D &&
      isFdmQuoteConfigured(item)
    ) {
      return this.resolveFdmQuoteUnitCost(item);
    }
    if (item.productId) {
      return this.resolveCatalogUnitCost(item.productId, item.characteristics);
    }
    const serviceType = item.serviceType ?? ServiceType.DISENO_GRAFICO;
    let cost = this.resolveDesignUnitCost(
      item.unitPrice,
      serviceType,
      item.budgetedHours,
    );
    if (
      item.includesPrint &&
      item.printPaperType &&
      Number(item.printWidthCm) > 0 &&
      Number(item.printLengthCm) > 0
    ) {
      cost += this.calculateImpresoPaperCost(
        item.printPaperType,
        Number(item.printWidthCm),
        Number(item.printLengthCm),
      ).paperCost;
    }
    return Math.round(cost);
  }

  /** Costo de impresión por unidad de una línea de diseño (0 si no lleva impresión). */
  resolveDesignPrintUnitCost(item: {
    includesPrint?: boolean;
    printPaperType?: PaperType;
    printWidthCm?: number;
    printLengthCm?: number;
  }): number {
    if (
      item.includesPrint &&
      item.printPaperType &&
      Number(item.printWidthCm) > 0 &&
      Number(item.printLengthCm) > 0
    ) {
      return this.calculateImpresoPaperCost(
        item.printPaperType,
        Number(item.printWidthCm),
        Number(item.printLengthCm),
      ).paperCost;
    }
    return 0;
  }

  /**
   * Costo de la línea completa. Diseño/modelado: el costo del diseño una vez
   * por línea + la impresión por unidad. Resto: costo unitario × cantidad.
   */
  resolveOrderItemLineCost(
    item: Parameters<CostCalculatorService['resolveOrderItemUnitCost']>[0] & {
      quantity: number;
      designUnitPrice?: number;
    },
  ): number {
    if (!item.serviceType || !isDesignService(item.serviceType)) {
      return orderLineCost(item, this.resolveOrderItemUnitCost(item));
    }
    const designCost =
      item.unitCost != null && Number.isFinite(Number(item.unitCost))
        ? Math.max(0, Number(item.unitCost))
        : this.resolveDesignUnitCost(
            item.designUnitPrice ?? item.unitPrice,
            item.serviceType,
            item.budgetedHours,
          );
    return Math.round(
      orderLineCost(item, designCost, this.resolveDesignPrintUnitCost(item)),
    );
  }

  resolveOrderUnitPrice(
    serviceType: ServiceType,
    productId: string | undefined,
    clientUnitPrice: number,
    selection?: OptionRef[],
  ): number {
    if (isDesignService(serviceType) || !productId) {
      return clientUnitPrice;
    }

    if (Number.isFinite(clientUnitPrice) && clientUnitPrice > 0) {
      return clientUnitPrice;
    }

    return this.resolveCatalogUnitPrice(productId, selection);
  }

  getDefaultFilamentPrice(
    brand: string | undefined,
    materialType: FilamentType | undefined,
  ): number | null {
    if (!materialType) return null;

    const matches = this.store.generalSettings.filamentPrices.filter(
      (p) => p.materialType === (materialType as string),
    );
    if (!matches.length) return null;

    if (brand) {
      const linked = this.store.brands?.find(
        (entry) => entry.name.toLowerCase() === brand.toLowerCase(),
      )?.id;
      const exact = matches.find((price) =>
        price.brandId && linked
          ? price.brandId === linked
          : price.brand?.toLowerCase() === brand.toLowerCase(),
      );
      if (exact) return exact.pricePerKg;
    }

    const total = matches.reduce((sum, p) => sum + p.pricePerKg, 0);
    return total / matches.length;
  }

  getDefaultResinPrice(
    brand: string | undefined,
    resinType: ResinType | string | undefined,
  ): number | null {
    if (!resinType) return null;

    const matches = this.store.generalSettings.resinPrices.filter(
      (p) => p.resinType === resinType,
    );
    if (!matches.length) return null;

    if (brand) {
      const linked = this.store.brands?.find(
        (entry) => entry.name.toLowerCase() === brand.toLowerCase(),
      )?.id;
      const exact = matches.find((price) =>
        price.brandId && linked
          ? price.brandId === linked
          : price.brand?.toLowerCase() === brand.toLowerCase(),
      );
      if (exact) return exact.pricePerLiter;
    }

    const total = matches.reduce((sum, p) => sum + p.pricePerLiter, 0);
    return total / matches.length;
  }

  getUnitPriceForSupply(
    category: SupplyCategory,
    brand?: string,
    filamentType?: FilamentType,
    resinType?: ResinType | string,
  ): { unitPrice: number; unit: string; fromSettings: boolean } | null {
    if (category === SupplyCategory.FDM) {
      const price = this.getDefaultFilamentPrice(brand, filamentType);
      if (price === null) return null;
      return { unitPrice: price, unit: 'kg', fromSettings: true };
    }
    if (category === SupplyCategory.RESINA && resinType) {
      const price = this.getDefaultResinPrice(brand, resinType);
      if (price === null) return null;
      return { unitPrice: price, unit: 'L', fromSettings: true };
    }
    if (category === SupplyCategory.RESINA && !resinType) {
      const washSupplies = this.store.supplies.filter(
        (supply) =>
          supply.category === SupplyCategory.RESINA && !supply.resinType,
      );
      if (!washSupplies.length) return null;
      const total = washSupplies.reduce(
        (sum, supply) => sum + Number(supply.unitPrice),
        0,
      );
      return {
        unitPrice: total / washSupplies.length,
        unit: 'L',
        fromSettings: false,
      };
    }
    return null;
  }

  private toCalculateCostDto(input: ProductPricingInput): CalculateCostDto {
    return {
      type: input.type,
      grams: input.grams,
      purgeGrams: input.purgeGrams,
      printTimeHours: input.printTimeHours,
      workTimeHours: input.workTimeHours,
      washMinutes: input.washMinutes,
      cureMinutes: input.cureMinutes,
      pressMinutes: input.pressMinutes,
      quantity: input.quantity,
      brand: input.brand,
      filamentType: input.filamentType,
      filaments: input.filaments,
      resinType: input.resinType,
      paperType: input.paperType,
      widthCm: input.widthCm,
      heightCm: input.heightCm,
      estampadoPrints: input.estampadoPrints,
      estampadoPressCycles: input.estampadoPressCycles,
      estampadoSupplies: input.estampadoSupplies,
      packagingSupplies: input.packagingSupplies,
      preferredPrinterId: input.preferredPrinterId,
    };
  }

  private hasEstampadoSupplyCost(input: ProductPricingInput): boolean {
    return normalizeEstampadoSupplies(input.estampadoSupplies).length > 0;
  }

  private hasEstampadoPaperCost(input: ProductPricingInput): boolean {
    const prints = normalizeEstampadoPrints(input.estampadoPrints, {
      paperType: input.paperType,
      impresoId: undefined,
      widthCm: input.widthCm,
      heightCm: input.heightCm,
    });
    if (prints.length) {
      return prints.some(
        (print) =>
          resolvePrintDimensions(print, (id) =>
            this.store.getImpresoById(id),
          ) != null,
      );
    }
    const widthCm = Number(input.widthCm) || 0;
    const heightCm = Number(input.heightCm) || 0;
    return Boolean(input.paperType) && widthCm > 0 && heightCm > 0;
  }

  private calculateMaterialCost(
    dto: CalculateCostDto,
    settings: GeneralSettings,
  ): number {
    return materialCost(dto, settings, this.store.supplies, (value) =>
      this.calcEstampadoMaterialCost(value),
    );
  }

  private calcEstampadoMaterialCost(dto: CalculateCostDto): number {
    const prints = normalizeEstampadoPrints(dto.estampadoPrints, {
      paperType: dto.paperType,
      impresoId: undefined,
      widthCm: dto.widthCm,
      heightCm: dto.heightCm,
    });

    let paperCost = 0;
    if (prints.length) {
      paperCost = prints.reduce((sum, print) => {
        const dims = resolvePrintDimensions(print, (id) =>
          this.store.getImpresoById(id),
        );
        if (!dims) {
          return sum;
        }
        const quantity = Math.max(1, Math.round(Number(print.quantity) || 1));
        return (
          sum +
          this.calculateImpresoPaperCost(
            dims.paperType,
            dims.widthCm,
            dims.heightCm,
          ).paperCost *
            quantity
        );
      }, 0);
    } else {
      const widthCm = Number(dto.widthCm) || 0;
      const heightCm = Number(dto.heightCm) || 0;
      if (dto.paperType && widthCm > 0 && heightCm > 0) {
        paperCost = this.calculateImpresoPaperCost(
          dto.paperType,
          widthCm,
          heightCm,
        ).paperCost;
      }
    }

    return paperCost;
  }

  private supplyUnitPrice = (supplyId: string): number => {
    const supply = this.store.getSupplyById(supplyId);
    return supply ? Number(supply.unitPrice) || 0 : 0;
  };

  /** Precio de insumos con el % guardado por línea (§16.6); sin ajustes, la fórmula de siempre. */
  private supplyPriceOf(lines: CalculateCostDto['estampadoSupplies']): number {
    return supplyPriceItems(
      lines,
      this.supplyUnitPrice,
      this.store.generalSettings.errorMarginPercent,
    ).total;
  }

  /** Precio del packaging propio con el % guardado por línea + el de las piezas (sin ajuste). */
  private packagingPriceOf(
    lines: CalculateCostDto['estampadoSupplies'],
    extraValue = 0,
  ): number {
    return packagingPriceItems(lines, this.supplyUnitPrice, extraValue).total;
  }

  private supplyValue(lines: CalculateCostDto['estampadoSupplies']): number {
    return supplyLinesValue(lines, (supplyId) => {
      const supply = this.store.getSupplyById(supplyId);
      return supply ? Number(supply.unitPrice) || 0 : 0;
    });
  }

  private getPaperPricePerSqm(paperType: PaperType): number {
    return paperPricePerSqm(
      paperType,
      this.store.generalSettings.paperPricesPerSqm,
    );
  }

  private calculateErrorMarginCost(
    materialCost: number,
    energyCost: number,
    machineCost: number,
    settings: GeneralSettings,
    purgeCost = 0,
  ): number {
    return errorMarginCost(
      materialCost,
      energyCost,
      machineCost,
      settings,
      purgeCost,
    );
  }
}
