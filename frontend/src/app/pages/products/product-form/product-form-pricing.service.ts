import { Injectable, inject } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import {
  CostBreakdown,
  GeneralSettings,
  Product,
  ProductType,
  isProductType3D,
} from '../../../core/models';
import { ProductPricingService } from '../../../core/services/product-pricing.service';
import { ProductCostCalculationService } from '../../../core/services/product-cost-calculation.service';
import { ProductCostCalculatorService } from './services/product-cost-calculator.service';
import { ProductPayloadBuilderService } from './services/product-payload-builder.service';
import { SettingsFacade } from '../../../store/settings/settings.facade';
import { ProductFormPricingFacade } from './store/product-form-pricing/product-form-pricing.facade';
import { ProductFormGroup } from './services/product-form-state-manager.service';
import {
  getMarginForProductType,
  marginLabelForProductType,
  normalizeProfitMargins,
  priceFromCostAndMargin,
  totalCostFromBreakdown,
} from '../../../shared/utils/pricing.util';
import {
  supplyCostFromValue,
  supplyErrorFromValue,
  supplyLinesValue,
} from '../../../shared/utils/supply-line-value.util';
import {
  clampMarginPercent,
  packagingPriceItems,
  percentFromTotal,
  supplyPriceItems,
} from '../../../shared/utils/price-items.util';
import {
  PriceRow,
  PriceRowChild,
  PriceRowPiece,
  PriceRowsResult,
  buildPriceRows,
  hasAdjustedLine,
  withLinePercent,
} from '../../../shared/utils/product-price-rows.util';
import {
  findProductById,
  pieceCostWithoutPackaging,
  piecePriceWithoutPackaging,
  resolveProductUnitCost,
  resolveProductUnitPrice,
} from '../../../shared/utils/product.helpers';
import { selectSupplies } from '../../../store/supplies/supplies.selectors';
import { Store } from '@ngrx/store';
import { totalFdmFilamentGrams, hasValidFdmFilamentInput } from '../../../shared/utils/fdm.helpers';
import {
  componentsCostTotal,
  componentsPriceTotal,
  formType,
  hasEstampadoPricingInput,
  isForm3D,
  isFormCombo,
  isFormEstampado,
  isFormFdm,
  isFormResina,
  usesFormPieceAssembly,
} from './product-form.view-model';

export interface ProductFormPricingContext {
  form: ProductFormGroup;
  catalogProducts: Product[];
  product: Product | null;
}

@Injectable()
export class ProductFormPricingService {
  private readonly productPricing = inject(ProductPricingService);
  private readonly productCost = inject(ProductCostCalculationService);
  private readonly costCalculator = inject(ProductCostCalculatorService);
  private readonly payloadBuilder = inject(ProductPayloadBuilderService);
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly pricingStore = inject(ProductFormPricingFacade);
  private readonly ngrxStore = inject(Store);
  private readonly suppliesSignal = this.ngrxStore.selectSignal(selectSupplies);

  /** Precio unitario de insumo: separa el packaging de las piezas (§27.4). */
  private readonly pieceUnitPrice = (supplyId: string): number =>
    this.productCost.supplyUnitPrice?.(supplyId) ?? 0;

  private context: ProductFormPricingContext | null = null;
  private costCalcTimer: ReturnType<typeof setTimeout> | null = null;
  private pricingPreviewSub: Subscription | null = null;
  private settingsSubscription: Subscription | null = null;

  readonly stateChanged$ = new Subject<void>();
  /**
   * Envuelve los cambios que hace el servicio solo (no el usuario), para que el
   * formulario los tome como estado inicial y no como «cambios sin guardar».
   */
  automaticChangeGuard: ((apply: () => void) => void) | null = null;

  cost = 0;
  costBreakdown: CostBreakdown | null = null;
  calculatingCost = false;
  computedPrice: number | null = null;
  private keepCatalogPrice = false;
  /** Costo anulado a propósito (p. ej. gramos en 0): no volver al costo guardado. */
  private costInvalidated = false;
  /** El usuario eligió explícitamente usar el precio calculado. */
  private useCalculatedPrice = false;
  appliedMarginPercent: number | null = null;
  profitMargins: GeneralSettings['profitMargins'] | null = null;

  bind(context: ProductFormPricingContext): void {
    this.context = context;
  }

  init(): void {
    const cached = this.settingsFacade.peekGeneralSettings();
    if (cached) {
      this.profitMargins = normalizeProfitMargins(cached.profitMargins);
    }

    this.settingsSubscription = this.settingsFacade
      .watchGeneralSettings()
      .subscribe((settings) => {
        if (!settings) return;
        this.profitMargins = normalizeProfitMargins(settings.profitMargins);
        if (this.keepCatalogPrice) {
          this.scheduleCostCalculation();
          return;
        }
        this.recalculatePriceFromCost();
        this.emitChange();
      });
  }

  destroy(): void {
    this.clearCostCalcTimer();
    this.pricingPreviewSub?.unsubscribe();
    this.settingsSubscription?.unsubscribe();
    this.stateChanged$.complete();
  }

  resetFromState(input: {
    cost: number;
    costBreakdown: CostBreakdown | null;
    computedPrice: number | null;
    appliedMarginPercent: number | null;
  }): void {
    this.cost = input.cost;
    this.costBreakdown = input.costBreakdown;
    this.computedPrice = input.computedPrice;
    this.appliedMarginPercent = input.appliedMarginPercent;
    // El precio guardado solo se muestra hasta que termina el recálculo.
    this.keepCatalogPrice = false;
    this.costInvalidated = false;
    this.useCalculatedPrice = false;
    // Estado recién cargado: el usuario todavía no eligió modo (E134).
    this.fixedModeChosenByUser = false;
    this.storedPriceChecked = false;
    this.manualUnitPrice = null;
    this.fixedModeValue = false;
    const suggested = this.context
      ? Number(this.context.form.controls.suggestedPrice.value) || 0
      : 0;
    if (suggested > 0) {
      this.adoptStoredManualPrice();
    }
  }

  /**
   * E134: un producto con precio cargado distinto del calculado (≥ $1) pasa
   * solo a «Precio fijo». Corre una vez por carga, cuando el cálculo terminó,
   * y no pisa lo que el usuario eligió a mano.
   */
  adoptFixedModeFromStoredPrice(): void {
    if (this.storedPriceChecked || !this.context) return;
    if (this.fixedModeChosenByUser || this.fixedModeValue) {
      this.storedPriceChecked = true;
      return;
    }
    const product = this.context.product;
    if (!product || product.type !== formType(this.context.form)) return;
    if (this.calculatingCost || this.useCalculatedPrice) return;
    // Un producto con % guardados por ítem (§16.6) sigue en «Calculado».
    if (this.hasPriceAdjustments) {
      this.storedPriceChecked = true;
      return;
    }
    const stored = Math.round(Number(product.price) || 0);
    const calculated = Number(this.finalPrice) || 0;
    if (stored <= 0 || calculated <= 0) return;
    this.storedPriceChecked = true;
    if (Math.abs(stored - calculated) < 1) return;
    const context = this.context;
    const apply = () => {
      this.fixedModeValue = true;
      this.manualUnitPrice = stored;
      const supply = this.fixedPriceSupplyAddon();
      const process = Math.round(stored - supply);
      context.form.controls.suggestedPrice.setValue(
        process > 0 ? process : null,
        { emitEvent: false },
      );
      this.pricingStore.setSuggestedPrice(stored);
    };
    if (this.automaticChangeGuard) this.automaticChangeGuard(apply);
    else apply();
  }

  /**
   * Precio guardado que se conserva al guardar: un producto "Calculado" no
   * cambia de precio sin que el usuario elija "Usar precio calculado".
   */
  heldCatalogPrice(): number | null {
    if (!this.context) return null;
    const product = this.context.product;
    if (!product || this.useCalculatedPrice) return null;
    if (product.type !== formType(this.context.form)) return null;
    const suggested = Number(this.context.form.controls.suggestedPrice.value);
    if (suggested > 0) return null;
    const stored = Math.round(Number(product.price) || 0);
    return stored > 0 ? stored : null;
  }

  get isUsingCalculatedPrice(): boolean {
    return this.useCalculatedPrice;
  }

  acceptCalculatedPrice(): void {
    this.useCalculatedPrice = true;
    this.emitChange();
  }

  clearPricingState(): void {
    this.costBreakdown = null;
    this.computedPrice = null;
    this.appliedMarginPercent = null;
  }

  get configuredProfitMargin(): number {
    if (!this.context || !this.profitMargins) return 0;
    return getMarginForProductType(formType(this.context.form), this.profitMargins);
  }

  /** Margen que se aplica al proceso: el % guardado (§16.6) o el del área. */
  private get activeProcessMargin(): number {
    const saved = this.context?.form.controls.processMarginPercent.value;
    return typeof saved === 'number' && Number.isFinite(saved)
      ? saved
      : this.configuredProfitMargin;
  }

  get displayedProfitMargin(): number {
    return this.appliedMarginPercent ?? this.configuredProfitMargin;
  }

  get configuredProfitMarginLabel(): string {
    if (!this.context) return '';
    return marginLabelForProductType(formType(this.context.form));
  }

  get effectiveCost(): number {
    if (!this.context) return 0;
    const form = this.context.form;
    const base = this.costCalculator.calculateEffectiveCost({
      type: formType(form),
      usesPieceAssembly: usesFormPieceAssembly(form),
      cost: this.cost,
      productCost: this.costInvalidated
        ? undefined
        : this.context.product?.cost,
      costBreakdown: this.costBreakdown,
      componentsCostTotal: componentsCostTotal(this.context.catalogProducts, form, this.pieceUnitPrice),
      components: form.controls.components.value,
    });
    if (usesFormPieceAssembly(form)) {
      return base + this.catalogSupplyCost() + this.catalogPackagingCost();
    }
    return base;
  }

  get finalPrice(): number {
    if (!this.context) return 0;
    const form = this.context.form;
    const suggestedPrice = form.controls.suggestedPrice.value;
    // Los insumos entran al precio a costo × 2 (§16.3).
    const supplyPrice = this.catalogSupplyPrice();
    // El packaging entra al precio a costo × 1,25, sin margen de error (§27.2).
    const packagingPrice = this.catalogPackagingPrice();

    if (suggestedPrice != null && Number(suggestedPrice) > 0) {
      return Number(suggestedPrice) + this.fixedPriceSupplyAddon();
    }

    if (usesFormPieceAssembly(form)) {
      const assemblyCost = Math.max(0, Number(this.cost) || 0);
      const listBase =
        this.assemblyPrice(assemblyCost, this.costBreakdown?.laborCost ?? 0) ?? 0;
      return listBase + supplyPrice + packagingPrice;
    }

    if (this.computedPrice != null) {
      return this.computedPrice;
    }

    const costValue = this.effectiveCost;
    if (costValue > 0 && this.profitMargins) {
      return priceFromCostAndMargin(
        costValue,
        this.activeProcessMargin,
        this.costBreakdown?.laborCost,
      );
    }
    return costValue;
  }

  get profit(): number {
    return this.costCalculator.calculateProfit(this.finalPrice, this.effectiveCost);
  }

  canAutoCalculate(): boolean {
    if (!this.context) return false;
    const form = this.context.form;
    return this.costCalculator.canAutoCalculate(
      formType(form),
      isFormCombo(form),
      usesFormPieceAssembly(form),
      form.controls.components.value,
      isFormEstampado(form),
      hasEstampadoPricingInput(form),
      isFormFdm(form),
      hasValidFdmFilamentInput(form.controls.filamentLines.value),
      isFormResina(form),
      form.controls.grams.value,
      isForm3D(form),
      this.catalogSupplyValue() + this.catalogPackagingValue() > 0,
    );
  }

  /**
   * Lista de un combo: suma de precios de lista de las piezas + armado sin
   * margen. Sin precios de pieza, vuelve al cálculo por costo y margen.
   */
  private assemblyPrice(totalCost: number, laborCost = 0): number | null {
    const partsPrice = this.context
      ? componentsPriceTotal(this.context.catalogProducts, this.context.form, this.pieceUnitPrice)
      : 0;
    if (partsPrice > 0) return partsPrice + laborCost;
    return totalCost > 0
      ? priceFromCostAndMargin(totalCost, this.activeProcessMargin, laborCost)
      : null;
  }

  applyPieceAssemblyTotals(): void {
    if (!this.context) return;
    const form = this.context.form;
    const components = form.controls.components.value;

    if (!components.length) {
      this.cost = 0;
      this.computedPrice = null;
      this.costBreakdown = null;
      this.emitChange();
      return;
    }

    const partsCost = componentsCostTotal(this.context.catalogProducts, form, this.pieceUnitPrice);
    const assemblyHours = Number(form.controls.assemblyTimeHours.value) || 0;
    const settings = this.settingsFacade.peekGeneralSettings();
    const laborCost =
      settings && assemblyHours > 0
        ? Math.round(assemblyHours * settings.laborCostPerHour)
        : 0;

    const supplyValue = this.catalogSupplyValue();
    const supplyError = supplyErrorFromValue(supplyValue, this.errorMarginPercent());

    this.cost = partsCost + laborCost;
    this.computedPrice = this.assemblyPrice(this.cost, laborCost);
    this.costBreakdown = {
      materialCost: partsCost,
      energyCost: 0,
      machineCost: 0,
      errorMarginCost: supplyError,
      laborCost,
      totalCost: partsCost + laborCost,
    };
    this.appliedMarginPercent = null;
    this.emitChange();
  }

  onComponentsChange(): void {
    if (!this.context) return;
    this.releaseCatalogPrice();
    if (usesFormPieceAssembly(this.context.form)) {
      this.applyPieceAssemblyTotals();
    }
    this.scheduleCostCalculation();
  }

  onProductionFieldChange(): void {
    this.releaseCatalogPrice();
    this.scheduleCostCalculation();
  }

  onIncludesPiecesChange(enabled: boolean): void {
    if (!this.context) return;
    const form = this.context.form;

    if (!enabled) {
      form.patchValue(
        {
          components: [],
          assemblyTimeHours: 0,
          componentPicker: '',
          componentQty: 1,
        },
        { emitEvent: false },
      );
    }

    this.clearPricingState();
    if (usesFormPieceAssembly(form)) {
      this.cost = 0;
    }
    this.onComponentsChange();
  }

  onTypeChange(): void {
    if (!this.context) return;
    const form = this.context.form;

    if (isFormCombo(form)) {
      form.patchValue(
        { includesPieces: true, published: true },
        { emitEvent: false },
      );
    }

    this.releaseCatalogPrice();
    this.pricingStore.setCatalogPrice(null);
    // El % del proceso era del área anterior (§16.6).
    form.controls.processMarginPercent.setValue(null, { emitEvent: false });
    this.costInvalidated = false;
    this.clearPricingState();
    this.scheduleCostCalculation();
  }

  prepareForSubmit(): { finalPrice: number; effectiveCost: number } {
    this.clearCostCalcTimer();
    this.pricingPreviewSub?.unsubscribe();
    this.pricingPreviewSub = null;
    this.calculatingCost = false;

    if (!this.context) {
      return { finalPrice: 0, effectiveCost: 0 };
    }

    const form = this.context.form;
    if (usesFormPieceAssembly(form)) {
      this.applyPieceAssemblyTotals();
    } else {
      this.recalculatePriceFromCost();
    }

    this.syncToStore();
    return {
      finalPrice: this.heldCatalogPrice() ?? this.finalPrice,
      effectiveCost: this.effectiveCost,
    };
  }

  scheduleCostCalculation(): void {
    if (!this.context) return;
    const form = this.context.form;

    this.clearCostCalcTimer();
    // Un cálculo en vuelo quedaría viejo: se cancela al reprogramar (E132).
    this.cancelPricingPreview();
    if (!this.canAutoCalculate()) {
      if (this.keepCatalogPrice) {
        this.publishCatalogPrice();
        return;
      }
      if (isFormEstampado(form) && !usesFormPieceAssembly(form)) {
        this.costBreakdown = null;
        if (!this.context.product) {
          this.cost = 0;
        }
      } else if (isForm3D(form) && !usesFormPieceAssembly(form)) {
        // Sin gramos válidos no hay costo: el panel no puede quedar con el viejo.
        this.cost = 0;
        this.costBreakdown = null;
        this.computedPrice = null;
        this.appliedMarginPercent = null;
        this.costInvalidated = true;
        this.pricingStore.setCatalogPrice(null);
        this.emitChange();
        return;
      } else if (
        !isForm3D(form) &&
        !isFormEstampado(form) &&
        !isFormCombo(form) &&
        !usesFormPieceAssembly(form)
      ) {
        this.cost = 0;
        this.costBreakdown = null;
        this.computedPrice = null;
      }
      this.recalculatePriceFromCost();
      return;
    }

    this.costInvalidated = false;
    if (!this.keepCatalogPrice) {
      this.computedPrice = null;
      this.appliedMarginPercent = null;
    }
    this.costCalcTimer = setTimeout(() => this.calculateCost(), 500);
  }

  private calculateCost(): void {
    if (!this.context) return;
    const form = this.context.form;

    if (usesFormPieceAssembly(form)) {
      this.applyPieceAssemblyTotals();
      return;
    }

    if (!isForm3D(form) && !isFormEstampado(form)) return;
    const hasSupplies =
      this.catalogSupplyValue() + this.catalogPackagingValue() > 0;
    if (
      isForm3D(form) &&
      isFormResina(form) &&
      Number(form.controls.grams.value) <= 0 &&
      !hasSupplies
    ) {
      return;
    }
    if (
      isFormFdm(form) &&
      !hasValidFdmFilamentInput(form.controls.filamentLines.value) &&
      !hasSupplies
    ) {
      return;
    }

    this.runPricingPreview();
  }

  private cancelPricingPreview(): void {
    if (!this.pricingPreviewSub) return;
    this.pricingPreviewSub.unsubscribe();
    this.pricingPreviewSub = null;
    this.calculatingCost = false;
  }

  private runPricingPreview(): void {
    const settings = this.settingsFacade.peekGeneralSettings();
    if (!settings) {
      this.settingsFacade.ensureLoaded().subscribe({
        next: (loaded) => this.runPricingPreviewWithSettings(loaded),
        error: () => {
          this.recalculatePriceFromCost();
          this.emitChange();
        },
      });
      return;
    }

    this.runPricingPreviewWithSettings(settings);
  }

  private runPricingPreviewWithSettings(settings: GeneralSettings): void {
    if (!this.context) return;
    const form = this.context.form;

    if (usesFormPieceAssembly(form)) {
      this.applyPieceAssemblyTotals();
      return;
    }

    this.pricingPreviewSub?.unsubscribe();
    this.calculatingCost = true;
    this.emitChange();

    this.pricingPreviewSub = this.productPricing
      .preview(
        this.buildPricingInput({ ignoreFixedPrice: true }),
        this.context.catalogProducts,
        settings,
      )
      .subscribe({
        next: (result) => {
          this.costBreakdown = result.breakdown;
          const resolvedCost =
            result.cost > 0
              ? result.cost
              : result.breakdown
                ? totalCostFromBreakdown(result.breakdown)
                : 0;

          if (usesFormPieceAssembly(form)) {
            this.cost =
              resolvedCost > 0
                ? resolvedCost
                : componentsCostTotal(this.context!.catalogProducts, form, this.pieceUnitPrice);
            this.computedPrice =
              this.cost > 0
                ? priceFromCostAndMargin(
                    this.cost,
                    result.configuredMarginPercent ??
                      this.configuredProfitMargin,
                    result.breakdown?.laborCost,
                  )
                : result.price > 0
                  ? result.price
                  : null;
          } else {
            this.cost = resolvedCost;
            const suggested = Number(form.controls.suggestedPrice.value);
            const priceFollowsCost =
              isForm3D(form) && resolvedCost > 0 && !(suggested > 0);
            if (priceFollowsCost) {
              this.keepCatalogPrice = false;
            }
            if (!this.keepCatalogPrice) {
              this.computedPrice =
                result.price > 0
                  ? result.price
                  : resolvedCost > 0
                    ? priceFromCostAndMargin(
                        resolvedCost,
                        result.configuredMarginPercent ??
                          this.configuredProfitMargin,
                        result.breakdown?.laborCost,
                      )
                    : 0;
              if (priceFollowsCost && this.computedPrice != null) {
                this.pricingStore.setCatalogPrice(this.computedPrice);
              }
            }
          }

          this.appliedMarginPercent =
            result.configuredMarginPercent ?? this.configuredProfitMargin;
          this.calculatingCost = false;
          this.pricingPreviewSub = null;
          this.emitChange();
        },
        error: () => {
          this.recalculatePriceFromCost();
          this.calculatingCost = false;
          this.pricingPreviewSub = null;
          this.emitChange();
        },
      });
  }

  private releaseCatalogPrice(): void {
    if (!this.keepCatalogPrice) return;
    this.keepCatalogPrice = false;
    this.pricingStore.setCatalogPrice(null);
  }

  private publishCatalogPrice(): void {
    const price = Number(this.computedPrice) || 0;
    if (price <= 0) return;
    this.pricingStore.setCatalogPrice(price);
    this.pricingStore.setCostContribution(
      'production',
      Math.max(0, Number(this.cost) || 0),
    );
  }

  private recalculatePriceFromCost(): void {
    if (!this.context || this.keepCatalogPrice) return;
    const form = this.context.form;
    const settings = this.settingsFacade.peekGeneralSettings();
    if (!settings) return;

    const suggestedPrice = form.controls.suggestedPrice.value;
    if (suggestedPrice != null && Number(suggestedPrice) > 0) {
      return;
    }

    if (usesFormPieceAssembly(form)) {
      const partsCost = componentsCostTotal(this.context.catalogProducts, form, this.pieceUnitPrice);
      const assemblyHours = Number(form.controls.assemblyTimeHours.value) || 0;
      const settings = this.settingsFacade.peekGeneralSettings();
      const laborCost =
        settings && assemblyHours > 0
          ? Math.round(assemblyHours * settings.laborCostPerHour)
          : 0;
      const supplyValue = this.catalogSupplyValue();
      const supplyError = supplyErrorFromValue(
        supplyValue,
        this.errorMarginPercent(),
      );
      this.cost = partsCost + laborCost;
      this.computedPrice = this.assemblyPrice(this.cost, laborCost);
      this.costBreakdown = {
        materialCost: partsCost,
        energyCost: 0,
        machineCost: 0,
        errorMarginCost: supplyError,
        laborCost,
        totalCost: partsCost + laborCost,
      };
      this.appliedMarginPercent = null;
      this.emitChange();
      return;
    }

    const costValue = this.effectiveCost;
    if (costValue <= 0) {
      return;
    }

    // costValue incluye valor + error de insumos: el margen va solo sobre el proceso.
    const supplyValue = this.catalogSupplyValue();
    const supplyCost = this.catalogSupplyCost();
    const packagingValue = this.catalogPackagingValue();
    const result = this.productPricing.priceWithSupplies(
      this.buildPricingInput({ ignoreFixedPrice: true }),
      Math.max(0, costValue - supplyCost - packagingValue),
      supplyValue,
      this.context.catalogProducts,
      settings,
      this.costBreakdown?.laborCost ?? 0,
      packagingValue,
    );
    this.cost = costValue;
    this.computedPrice = result.price;
    this.appliedMarginPercent = result.configuredMarginPercent ?? null;
    this.emitChange();
  }

  /**
   * `ignoreFixedPrice`: el preview calcula el precio «Calculado» aunque haya
   * precio fijo, para poder mostrarlo al lado del fijo (§16.1.1).
   */
  private buildPricingInput(options: { ignoreFixedPrice?: boolean } = {}) {
    if (!this.context) {
      throw new Error('ProductFormPricingService: context not bound');
    }

    const form = this.context.form;
    const v = form.getRawValue();

    return this.payloadBuilder.buildPricingInput(
      v.type,
      v.type === ProductType.COMBO || v.includesPieces,
      v.components,
      v.assemblyTimeHours,
      options.ignoreFixedPrice ? null : v.suggestedPrice,
      this.cost,
      this.context.product?.cost,
      v.type === ProductType.COMBO,
      isProductType3D(v.type),
      v.type === ProductType.FDM,
      totalFdmFilamentGrams(v.filamentLines),
      v.grams,
      v.printTimeHours,
      v.workTimeHours,
      v.filamentLines,
      v.filamentType,
      v.type === ProductType.RESINA,
      v.resinType,
      v.colorId,
      v.washMinutes,
      v.cureMinutes,
      v.prints,
      v.pressCycles,
      v.supplyLines,
      v.purgeGrams,
      v.preferredPrinterId,
      v.packagingLines,
      v.sumPiecesPackaging,
      v.processMarginPercent,
    );
  }

  private clearCostCalcTimer(): void {
    if (this.costCalcTimer) {
      clearTimeout(this.costCalcTimer);
      this.costCalcTimer = null;
    }
  }

  private emitChange(): void {
    this.adoptFixedModeFromStoredPrice();
    this.syncToStore();
    this.stateChanged$.next();
  }

  private syncToStore(): void {
    if (!this.context) {
      return;
    }

    const form = this.context.form;
    this.pricingStore.setCalculating(this.calculatingCost);
    if (usesFormPieceAssembly(form)) {
      const partsCost = componentsCostTotal(this.context.catalogProducts, form, this.pieceUnitPrice);
      const partsPrice = componentsPriceTotal(this.context.catalogProducts, form, this.pieceUnitPrice);
      const laborCost = Math.max(0, (Number(this.cost) || 0) - partsCost);
      this.pricingStore.setCostContribution('components', partsCost);
      if (laborCost > 0) {
        this.pricingStore.setCostContribution('assembly', laborCost);
      } else {
        this.pricingStore.clearCostContribution('assembly');
      }
      this.pricingStore.clearCostContribution('production');
      const assemblySupply = this.catalogSupplyValue();
      if (assemblySupply > 0) {
        // «supplies» = valor; el error del insumo va en supplyError para el total.
        this.pricingStore.setCostContribution('supplies', assemblySupply);
        const supplyError = this.catalogSupplyCost() - assemblySupply;
        if (supplyError > 0) {
          this.pricingStore.setCostContribution('supplyError', supplyError);
        } else {
          this.pricingStore.clearCostContribution('supplyError');
        }
      } else {
        this.pricingStore.clearCostContribution('supplies');
        this.pricingStore.clearCostContribution('supplyError');
      }
      this.syncPackagingContribution();
      this.pricingStore.setComponentsPrice(partsPrice);
      this.pricingStore.setCostBreakdown(this.costBreakdown);
    } else {
      this.pricingStore.setCostBreakdown(this.costBreakdown);
      this.pricingStore.clearCostContribution('components');
      this.pricingStore.clearCostContribution('supplyError');
      this.pricingStore.setComponentsPrice(0);
      // supplies = valor; production = proceso + error del insumo (total = effectiveCost).
      const supplyValue = this.catalogSupplyValue();
      this.pricingStore.setCostContribution(
        'production',
        Math.max(
          0,
          this.effectiveCost - supplyValue - this.catalogPackagingValue(),
        ),
      );
      this.syncPackagingContribution();
      if (supplyValue > 0) {
        this.pricingStore.setCostContribution('supplies', supplyValue);
      } else {
        this.pricingStore.clearCostContribution('supplies');
      }
    }

    if (this.appliedMarginPercent != null) {
      this.pricingStore.setAppliedMargin(this.appliedMarginPercent);
    }
    const savedProcessMargin = form.controls.processMarginPercent.value;
    this.pricingStore.setPriceAdjustments({
      supplyPrice: hasAdjustedLine(form.controls.supplyLines.value)
        ? this.catalogSupplyPrice()
        : null,
      packagingPrice: hasAdjustedLine(form.controls.packagingLines.value)
        ? this.catalogPackagingPrice()
        : null,
      processMarginPercent:
        typeof savedProcessMargin === 'number' &&
        Number.isFinite(savedProcessMargin)
          ? savedProcessMargin
          : null,
    });

    const process = Number(form.controls.suggestedPrice.value) || 0;
    if (process > 0) {
      this.manualUnitPrice = process + this.fixedPriceSupplyAddon();
      this.pricingStore.setSuggestedPrice(this.manualUnitPrice);
      return;
    }
    if (this.manualUnitPrice != null && this.manualUnitPrice > 0) {
      this.pricingStore.setSuggestedPrice(this.manualUnitPrice);
      return;
    }
    this.pricingStore.setSuggestedPrice(null);
  }

  /** Precio unitario que el usuario escribió. Null si sigue el calculado. */
  manualUnitPrice: number | null = null;

  /**
   * El usuario eligió «Precio fijo». Se mantiene aunque el precio quede vacío o
   * en 0: ahí cuenta como faltante, el modo no vuelve solo a «Calculado».
   */
  private fixedModeValue = false;
  private fixedModeChosenByUser = false;
  private storedPriceChecked = false;

  get fixedPriceMode(): boolean {
    return this.fixedModeValue;
  }

  set fixedPriceMode(value: boolean) {
    this.fixedModeChosenByUser = true;
    this.fixedModeValue = value;
  }

  /** «Precio fijo» elegido pero sin un precio mayor a 0: no se puede guardar. */
  get fixedPriceMissing(): boolean {
    return this.fixedPriceMode && !(Number(this.manualUnitPrice) > 0);
  }

  // ── Costo, % y total por ítem (§16.6) ───────────────────────────────

  /** Algún ítem tiene un % de ganancia guardado. */
  get hasPriceAdjustments(): boolean {
    if (!this.context) return false;
    const form = this.context.form;
    const process = form.controls.processMarginPercent.value;
    return (
      (typeof process === 'number' && Number.isFinite(process)) ||
      hasAdjustedLine(form.controls.supplyLines.value) ||
      hasAdjustedLine(form.controls.packagingLines.value) ||
      form.controls.components.value.some(
        (item) =>
          typeof item.marginPercent === 'number' &&
          Number.isFinite(item.marginPercent),
      )
    );
  }

  /**
   * Filas de la tabla Ítem | Costo | % | Total: cada pieza, el proceso (con su
   * desglose), insumos, packaging y la mano de obra. La suma de totales es el
   * precio calculado de lista.
   */
  priceItems(): PriceRowsResult {
    if (!this.context) {
      return buildPriceRows({
        unitPriceOf: () => 0,
        supplyName: () => '',
        errorMarginPercent: 0,
      });
    }
    const form = this.context.form;
    const catalog = this.context.catalogProducts;
    const errorPercent = this.errorMarginPercent();
    const labor = Math.max(0, Number(this.costBreakdown?.laborCost) || 0);
    const supplies = this.suppliesSignal();
    const supplyName = (id: string) =>
      supplies.find((item) => item.id === id)?.name ?? 'Insumo';

    let pieces: PriceRowPiece[] = [];
    let process: Parameters<typeof buildPriceRows>[0]['process'] = null;
    if (usesFormPieceAssembly(form)) {
      pieces = form.controls.components.value.map((item, index) => {
        const part = findProductById(catalog, item.productId);
        const unit =
          part?.type === ProductType.COMBO && (part.price ?? 0) > 0
            ? part.price
            : resolveProductUnitPrice(part, catalog);
        return {
          index,
          name: part?.name ?? 'Pieza',
          quantity: Math.max(1, Number(item.quantity) || 1),
          unitCost: pieceCostWithoutPackaging(
            part,
            resolveProductUnitCost(part, catalog),
            catalog,
            this.pieceUnitPrice,
          ),
          listUnitPrice: piecePriceWithoutPackaging(
            part,
            unit,
            catalog,
            this.pieceUnitPrice,
          ),
          marginPercent: item.marginPercent,
        };
      });
    } else {
      const cost = Math.max(
        0,
        this.effectiveCost -
          this.catalogSupplyCost() -
          this.catalogPackagingCost() -
          labor,
      );
      process = {
        cost,
        areaMarginPercent: this.configuredProfitMargin,
        adjustPercent: form.controls.processMarginPercent.value,
        children: this.processBreakdownRows(),
      };
    }

    return buildPriceRows({
      supplyLines: form.controls.supplyLines.value,
      packagingLines: form.controls.packagingLines.value,
      packagingExtraValue: this.packagingPiecesValue(),
      unitPriceOf: this.pieceUnitPrice,
      supplyName,
      errorMarginPercent: errorPercent,
      pieces,
      process,
      laborCost: labor,
      laborName: usesFormPieceAssembly(form)
        ? 'Armado (mano de obra)'
        : 'Mano de obra',
    });
  }

  /**
   * Desglose del proceso. `errorMarginCost` del desglose ya suma el error de
   * los insumos: acá se resta, porque ese error es de la fila del insumo.
   */
  private processBreakdownRows(): PriceRowChild[] {
    const breakdown = this.costBreakdown;
    if (!breakdown || !this.context) return [];
    const estampado = isFormEstampado(this.context.form);
    const supplyError = supplyErrorFromValue(
      this.catalogSupplyValue(),
      this.errorMarginPercent(),
    );
    const rows: PriceRowChild[] = [
      { label: estampado ? 'Impresos' : 'Material', cost: breakdown.materialCost },
      { label: 'Purga AMS', cost: breakdown.purgeCost ?? 0 },
      { label: estampado ? 'Luz (plancha)' : 'Luz', cost: breakdown.energyCost },
      { label: estampado ? 'Plancha' : 'Máquina', cost: breakdown.machineCost },
      {
        label: 'Margen de error',
        cost: Math.max(0, (breakdown.errorMarginCost ?? 0) - supplyError),
      },
    ];
    return rows
      .map((row) => ({ ...row, cost: Math.round(Number(row.cost) || 0) }))
      .filter((row) => row.cost > 0);
  }

  /** Cambia el % de ganancia de una fila (null vuelve al por defecto). */
  setItemPercent(row: PriceRow, percent: number | null): void {
    if (!row.editable) return;
    if (percent === null || !Number.isFinite(percent)) {
      this.resetItem(row);
      return;
    }
    this.applyItemPercent(row, clampMarginPercent(percent));
  }

  /** Cambia el total de una fila: guarda el % que lleva del costo a ese total. */
  setItemTotal(row: PriceRow, total: number | null): void {
    if (!row.editable) return;
    if (total === null || !Number.isFinite(total)) {
      this.resetItem(row);
      return;
    }
    const percent = percentFromTotal(row.cost, total);
    if (percent === null) return;
    this.applyItemPercent(row, clampMarginPercent(percent));
  }

  /** Borra el % guardado de la fila: vuelve a su regla por defecto. */
  resetItem(row: PriceRow): void {
    this.applyItemPercent(row, null);
  }

  private applyItemPercent(row: PriceRow, percent: number | null): void {
    if (!this.context) return;
    const form = this.context.form;
    this.releaseCatalogPrice();
    switch (row.kind) {
      case 'supply': {
        const control = form.controls.supplyLines;
        control.setValue(withLinePercent(control.value, row.refId, percent));
        control.markAsDirty();
        break;
      }
      case 'packaging': {
        const control = form.controls.packagingLines;
        control.setValue(withLinePercent(control.value, row.refId, percent));
        control.markAsDirty();
        break;
      }
      case 'piece': {
        const control = form.controls.components;
        const index = Number(row.refId);
        control.setValue(
          control.value.map((item, position) => {
            if (position !== index) return item;
            const next = { ...item };
            if (percent === null) delete next.marginPercent;
            else next.marginPercent = percent;
            return next;
          }),
        );
        control.markAsDirty();
        break;
      }
      case 'process': {
        const control = form.controls.processMarginPercent;
        control.setValue(percent);
        control.markAsDirty();
        break;
      }
      default:
        return;
    }
    // Cambiar un % es pedir el precio calculado: sigue en «Calculado».
    this.useCalculatedPrice = true;
    this.pricingStore.setCatalogPrice(null);
    if (usesFormPieceAssembly(form)) {
      this.applyPieceAssemblyTotals();
    } else {
      this.recalculatePriceFromCost();
      this.emitChange();
    }
  }

  /** Costo de los insumos de catálogo. */
  supplyValue(): number {
    return this.catalogSupplyValue();
  }

  /** Valor del packaging del producto (y de las piezas con el tilde). */
  packagingValue(): number {
    return this.catalogPackagingValue();
  }

  /** Precio del packaging: valor × 1,25 (§27.2). */
  packagingPrice(): number {
    return this.catalogPackagingPrice();
  }

  /** Precio de los insumos de catálogo (valor × 2 + error). */
  supplyPrice(): number {
    return this.catalogSupplyPrice();
  }

  /** Costo de insumos con margen de error (valor + error). */
  supplyCostWithError(): number {
    return this.catalogSupplyCost();
  }

  /** El número del campo es el precio unitario. El sugerido guarda solo el proceso. */
  applyManualUnitPrice(fullPrice: number): void {
    if (!this.context) return;
    const typed = Math.round(Number(fullPrice) || 0);
    if (typed <= 0) {
      this.clearManualUnitPrice();
      return;
    }
    this.manualUnitPrice = typed;
    this.fixedPriceMode = true;
    const supply = this.fixedPriceSupplyAddon();
    const process = Math.round(typed - supply);
    this.context.form.controls.suggestedPrice.setValue(
      process > 0 ? process : null,
      { emitEvent: false },
    );
    this.pricingStore.setSuggestedPrice(typed);
  }

  clearManualUnitPrice(): void {
    this.manualUnitPrice = null;
    if (!this.context) return;
    this.context.form.controls.suggestedPrice.setValue(null, {
      emitEvent: false,
    });
    this.pricingStore.setSuggestedPrice(null);
  }

  /** Al reabrir, el precio unitario es el proceso guardado más los insumos. */
  adoptStoredManualPrice(): void {
    if (!this.context) return;
    const process = Number(this.context.form.controls.suggestedPrice.value) || 0;
    if (process <= 0) {
      this.manualUnitPrice = null;
      return;
    }
    this.manualUnitPrice = process + this.fixedPriceSupplyAddon();
    this.fixedModeValue = true;
    this.pricingStore.setSuggestedPrice(this.manualUnitPrice);
  }

  /**
   * Con precio fijo, el fijo es el precio de lista final en todos los tipos:
   * no se le suma nada encima (insumos, packaging ni armado) (§16.1.1).
   */
  private fixedPriceSupplyAddon(): number {
    return 0;
  }

  /**
   * Precio de insumos del catálogo: valor × 2 + error (§16.3), con el % de
   * ganancia guardado en cada línea si lo hay (§16.6).
   */
  private catalogSupplyPrice(): number {
    if (!this.context) return 0;
    return supplyPriceItems(
      this.context.form.controls.supplyLines.value,
      this.pieceUnitPrice,
      this.errorMarginPercent(),
    ).total;
  }

  /** Costo de insumos: valor + error del insumo (§16.3). */
  private catalogSupplyCost(): number {
    return supplyCostFromValue(
      this.catalogSupplyValue(),
      this.errorMarginPercent(),
    );
  }

  /** Valor de insumos del catálogo: cantidad × precio unitario (sin error). */
  private catalogSupplyValue(): number {
    if (!this.context) return 0;
    return this.productCost.supplyLinesValue(
      this.context.form.controls.supplyLines.value,
    );
  }

  /**
   * Valor del packaging: el propio más, en un combo con el tilde, el de las
   * piezas × cantidad (§27.4). La lógica vive en `productPackagingValue`.
   */
  private catalogPackagingValue(): number {
    if (!this.context) return 0;
    const form = this.context.form;
    return this.productPricing.packagingValue(
      {
        type: formType(form),
        components: form.controls.components?.value ?? [],
        packagingSupplies: form.controls.packagingLines?.value ?? [],
        sumPiecesPackaging: form.controls.sumPiecesPackaging?.value === true,
      },
      this.context.catalogProducts,
    );
  }

  /** Costo del packaging = su valor (§27.2). */
  private catalogPackagingCost(): number {
    return Math.round(this.catalogPackagingValue());
  }

  /**
   * Precio del packaging: valor × 1,25, sin margen de error (§27.2), con el %
   * guardado en cada línea propia (§16.6). El de las piezas no se ajusta.
   */
  private catalogPackagingPrice(): number {
    if (!this.context) return 0;
    const lines = this.context.form.controls.packagingLines.value;
    return packagingPriceItems(
      lines,
      this.pieceUnitPrice,
      this.packagingPiecesValue(),
    ).total;
  }

  /** Valor del packaging de las piezas (combo con el tilde). */
  private packagingPiecesValue(): number {
    if (!this.context) return 0;
    const own = supplyLinesValue(
      this.context.form.controls.packagingLines.value,
      this.pieceUnitPrice,
    );
    return Math.max(0, this.catalogPackagingValue() - own);
  }

  private syncPackagingContribution(): void {
    const value = this.catalogPackagingValue();
    if (value > 0) {
      this.pricingStore.setCostContribution('packaging', value);
    } else {
      this.pricingStore.clearCostContribution('packaging');
    }
  }

  private errorMarginPercent(): number {
    const settings = this.settingsFacade.peekGeneralSettings();
    return Number(settings?.errorMarginPercent) || 0;
  }
}
