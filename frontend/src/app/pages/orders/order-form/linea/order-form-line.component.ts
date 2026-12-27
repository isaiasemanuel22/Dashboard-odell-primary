import { NgClass } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  DbCheckboxComponent,
  DbIconTrashComponent,
  DbInputComponent,
  DbSelectComponent,
} from '@general-components';
import {
  resolveOrderQuoteCureMinutes,
  resolveOrderQuoteWashMinutes,
} from '../../../../components/order-quote-composition.util';
import { DbSelectOption } from '../../../../components/dashboard-form/db-select/db-select.types';
import { OrderQuote3dCompositionComponent } from './order-quote-3d-composition/order-quote-3d-composition.component';
import {
  Attach3mfFn,
  OrderLine3mfImportComponent,
} from './order-line-3mf-import/order-line-3mf-import.component';
import { OrderLine3mfData } from './order-line-3mf-import/order-line-3mf.util';
import { OrderQuoteDesignCompositionComponent } from './order-quote-design-composition/order-quote-design-composition.component';
import { OrderQuoteEstampadoCompositionComponent } from './order-quote-estampado-composition/order-quote-estampado-composition.component';
import { OrderLinePricingComponent } from './order-line-pricing/order-line-pricing.component';
import { MobileStepperComponent } from '../../../../components/mobile-stepper/mobile-stepper.component';
import {
  CostBreakdown,
  FdmFilamentLine,
  FilamentType,
  GeneralSettings,
  ImpresoWithCost,
  OrderLineDraft,
  PaperType,
  PriceType,
  Product,
  ProductType,
  ServiceProfitMargins,
  ServiceType,
  Supply,
  WholesaleDiscountSettings,
} from '../../../../core/models';
import { ImpresosService } from '../../../../core/services/impresos.service';
import { ProductCostCalculationService } from '../../../../core/services/product-cost-calculation.service';
import { SuppliesService } from '../../../../core/services/settings.service';
import { SettingsFacade } from '../../../../store/settings/settings.facade';
import { FormDialogService } from '../../../../modals/public-api';
import { serviceTypeLabel } from '../../../../shared/constants/labels';
import {
  isCatalogInsumo,
  catalogCostChangeIgnoringPackaging,
  packagingPriceFromValue,
  supplyErrorFromValue,
  supplyPriceFromValue,
  supplyLinesValue,
} from '../../../../shared/utils/supply-line-value.util';
import { CurrencyArsPipe } from '../../../../shared/pipes/labels.pipe';
import {
  applyImpresoToDesignLine,
  syncDesignPrintPricing,
} from '../../../../shared/utils/design-print.util';
import {
  normalizeEstampadoPrints,
  normalizeEstampadoSupplies,
  printQuantity,
  resolvePrintDimensions,
  totalEstampadoPressMinutes,
} from '../../../../shared/utils/estampado.helpers';
import {
  createEmptyFdmFilamentLine,
  normalizeFdmFilaments,
  totalFdmFilamentGrams,
} from '../../../../shared/utils/fdm.helpers';
import { filamentTypeDisplayLabel } from '../../../../shared/utils/filament-type.util';
import { calculateMachineOverhead } from '../../../../shared/utils/machine-profile.util';
import {
  calculateLinePriceTotal,
  isDesignService,
  isGraphicDesignService,
  isSupplyOrderLine,
  isThirdPartyService,
  isLineBlank,
  lineConceptError as orderLineConceptError,
  lineQuantityError as orderLineQuantityError,
  lineUnitPriceError as orderLineUnitPriceError,
  orderLineReservedNote,
  orderLineStockHint,
  productMatchesServiceType,
} from '../../../../shared/utils/order.helpers';
import {
  applyProductSpecsToEstampadoLine,
  estampadoMargin,
  isEstampadoLine,
  isEstampadoQuoteConfigured,
  shouldShowEstampadoQuoteFields,
  syncEstampadoQuotePricing,
} from '../../../../shared/utils/order-estampado-quote.util';
import {
  applyProductSpecsToFdmLine,
  impresion3DMargin,
  isFdmQuoteConfigured,
  isImpresion3DLine,
  lineHasCatalogSupplies,
  isResinQuoteConfigured,
  isResinQuoteLine,
  lineSuppliesForDisplay,
  shouldShowFdmQuoteFields,
  syncFdmQuotePricing,
} from '../../../../shared/utils/order-fdm-quote.util';
import { defaultPricedResinTypeCode } from '../../../../shared/utils/resin-type.util';
import {
  getMarginForService,
  priceFromCostAndMargin,
} from '../../../../shared/utils/pricing.util';
import {
  productComponentSelectLabel,
  resolveProductUnitCost,
} from '../../../../shared/utils/product.helpers';
import {
  applyLinePercent,
  applyLineTotal,
  isLinePercentEditable,
  lineProfit,
  LineProfitInput,
} from '../../../../shared/utils/line-profit.util';
import {
  toLineProfitInput,
  writeLineProfitToLine,
} from '../order-form-line-profit.util';
import {
  lineListUnitPrice,
  linePreviewUnitPrice,
  lineWholesaleFloorApplied,
  wholesaleAppliesToService,
  isWholesaleMarginBelowArea,
  wholesaleMarginPercentOnCost,
} from '../../../../shared/utils/order-wholesale-preview.util';
import {
  normalizeWholesaleDiscount,
  WHOLESALE_FLOOR_NOTE,
  wholesalePriceFromList,
} from '../../../../shared/utils/wholesale-example.util';
import { combineLatest } from 'rxjs';
import { shortId, sortAndDisambiguateOptions } from '../../../../shared/utils/search-text.util';
import { formatCurrencyArs } from '../../../../shared/utils/currency-ars.util';
import {
  hasProductDiscount,
  productDiscountLabel,
  productSalePrice,
} from '../../../../shared/utils/product-discount.util';

export type OrderFormLineVariant = 'quote' | 'order';

@Component({
  selector: 'app-order-form-line',
  standalone: true,
  imports: [
    NgClass,
    FormsModule,
    DbInputComponent,
    DbSelectComponent,
    DbCheckboxComponent,
    DbIconTrashComponent,
    CurrencyArsPipe,
    OrderQuote3dCompositionComponent,
    OrderLine3mfImportComponent,
    OrderQuoteEstampadoCompositionComponent,
    OrderQuoteDesignCompositionComponent,
    OrderLinePricingComponent,
    MobileStepperComponent,
  ],
  templateUrl: './order-form-line.component.html',
  styleUrls: [
    './order-form-line.component.scss',
    './order-form-line.mobile.scss',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderFormLineComponent implements OnInit {
  readonly ServiceType = ServiceType;

  private readonly settingsFacade = inject(SettingsFacade);
  private readonly costCalculator = inject(ProductCostCalculationService);
  private readonly suppliesService = inject(SuppliesService);
  private readonly impresosService = inject(ImpresosService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) line!: OrderLineDraft;
  @Input({ required: true }) lineIndex!: number;
  @Input() variant: OrderFormLineVariant = 'order';
  /** El padre intentó guardar: se muestran los errores aunque no se haya tocado el campo. */
  @Input() showErrors = false;
  unitPriceTouched = false;
  @Input() products: Product[] = [];
  /** Unidades que el pedido en edición ya reservó, por producto. */
  @Input() ownReservedByProduct: Record<string, number> = {};
  @Input() serviceTypeOptions: Array<{ value: ServiceType; label: string }> = [];
  @Input() paperTypeOptions: DbSelectOption[] = [];
  /** Pedido v1: tipo de precio y descuento mayorista para la vista previa. */
  @Input() priceType: PriceType = PriceType.LISTA;
  @Input() wholesaleApplied = false;
  @Input() wholesaleDiscount: WholesaleDiscountSettings =
    normalizeWholesaleDiscount(null);

  /** Guarda el .3mf cargado en los adjuntos del pedido o presupuesto. */
  @Input() attach3mf: Attach3mfFn | null = null;
  @Output() remove = new EventEmitter<void>();
  @Output() linkPrintChange = new EventEmitter<boolean>();
  @Output() changed = new EventEmitter<void>();

  /** Solo quote: colapso local. */
  collapsed = false;

  /**
   * Mobile (pedido): composición de costo plegada.
   * `null` = aún no tocado → se deriva de `isCostCompositionReady`.
   */
  private costCompositionExpandedOverride: boolean | null = null;

  private generalSettings: GeneralSettings | null = null;
  private profitMargins: ServiceProfitMargins | null = null;
  private supplies: Supply[] = [];
  private impresos: ImpresoWithCost[] = [];
  /** Packaging de la línea la última vez que se ajustó el precio de catálogo (§27.3). */
  private packagingBaseline: NonNullable<OrderLineDraft['packagingSupplies']> =
    [];

  ngOnInit(): void {
    this.packagingBaseline = structuredClone(this.line.packagingSupplies ?? []);
    combineLatest([
      this.settingsFacade.watchGeneralSettings(),
      this.settingsFacade.profitMargins$,
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([settings, margins]) => {
        this.generalSettings = settings;
        this.profitMargins = margins;
        this.syncMarginBase();
        this.cdr.markForCheck();
      });

    this.suppliesService
      .watchSupplies()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => {
        this.supplies = items;
        this.syncMarginBase();
        this.cdr.markForCheck();
      });

    this.impresosService
      .getImpresos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => {
        this.impresos = items;
        this.syncMarginBase();
        this.cdr.markForCheck();
      });
  }

  /** Elemento raíz de la línea (para llevar la vista desde el resumen de faltantes). */
  readonly hostElement: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Abre la línea si está colapsada. */
  expand(): void {
    if (!this.collapsed) return;
    this.collapsed = false;
    this.cdr.detectChanges();
  }

  toggleCollapsed(): void {
    this.collapsed = !this.collapsed;
    this.cdr.markForCheck();
  }

  /**
   * Costo actual del catálogo cuando difiere del costo guardado en la línea
   * (el pedido arrastra un costo viejo). `null` si coinciden o no aplica.
   */
  get catalogCostChange(): number | null {
    if (!this.line.productId?.trim() || !this.hasCostComposition) return null;
    if (this.line.unitCost == null) return null;
    const product = this.products.find((p) => p.id === this.line.productId);
    return catalogCostChangeIgnoringPackaging(
      Number(this.line.unitCost) || 0,
      this.packagingValueOf(this.line.packagingSupplies),
      this.productUnitCost(),
      product
        ? this.packagingValueOf(this.productPackagingLines(product))
        : 0,
    );
  }

  updateCostFromCatalog(): void {
    const catalog = this.catalogCostChange;
    if (catalog == null) return;
    this.line.unitCost = catalog;
    this.emitChanged();
  }

  toggleCostComposition(): void {
    this.costCompositionExpandedOverride = !this.costCompositionExpanded;
    this.cdr.markForCheck();
  }

  /** Datos suficientes para costear la composición (gramos, etc.). */
  get isCostCompositionReady(): boolean {
    if (this.line.productId?.trim()) return true;
    if (isDesignService(this.line.serviceType)) {
      // Completa si hay costo fijo cargado o horas presupuestadas (el concepto se valida aparte).
      return this.chargeModeFor() === 'fixed'
        ? (Number(this.line.unitCost) || 0) > 0
        : (Number(this.line.budgetedHours) || 0) > 0;
    }
    if (isImpresion3DLine(this.line.serviceType)) {
      if (isResinQuoteLine(this.line, this.product ?? undefined)) {
        return isResinQuoteConfigured(this.line);
      }
      return isFdmQuoteConfigured(this.line);
    }
    if (isEstampadoLine(this.line.serviceType)) {
      return isEstampadoQuoteConfigured(this.line);
    }
    return true;
  }

  get costCompositionExpanded(): boolean {
    if (this.costCompositionExpandedOverride != null) {
      return this.costCompositionExpandedOverride;
    }
    return !this.isCostCompositionReady;
  }

  get hasCostComposition(): boolean {
    return this.showFdm() || this.showEstampado() || this.isDesign();
  }

  get lineMarginPercent(): number | null {
    return this.unitMarginPercent(this.appliedUnitPrice);
  }

  /**
   * Margen de un precio unitario sobre la base de la línea (2026-12-13): al
   * precio calculado da el margen del área; la ganancia real va en $.
   */
  private unitMarginPercent(price: number): number | null {
    const cost = this.unitCost;
    if (!(cost > 0) || !(price > 0)) return null;
    const unitBase = Number(this.line.unitMarginBase);
    const base = unitBase > 0 ? unitBase : cost;
    return Math.round(((price - cost) / base) * 100);
  }

  /**
   * Base del margen (ver `line-profit.util`): la parte del costo unitario que
   * lleva el margen del área = (calculado − costo) ÷ margen. Sin margen o sin
   * precio calculado, sin base (el % queda sobre el costo).
   */
  private marginBaseFor(): number | undefined {
    if (!this.profitMargins) return undefined;
    const estampado = isEstampadoLine(this.line.serviceType);
    if (!estampado && !isImpresion3DLine(this.line.serviceType)) {
      return undefined;
    }
    const margin = estampado
      ? estampadoMargin(this.profitMargins)
      : impresion3DMargin(this.profitMargins);
    const cost = this.unitCost;
    const calculated = this.calculatedUnitPrice();
    if (!(margin > 0) || !(cost > 0) || !(calculated > cost)) return undefined;
    return (calculated - cost) / (margin / 100);
  }

  private syncMarginBase(): void {
    this.line.unitMarginBase = this.marginBaseFor();
  }

  get appliedUnitPrice(): number {
    if (this.showWholesaleColumns) return this.wholesaleUnitPricePreview;
    return this.editableUnitPrice;
  }

  get appliedUnitPriceLabel(): string {
    return `${this.money(this.appliedUnitPrice)} c/u`;
  }

  adjustQuantity(delta: number): void {
    const next = Math.max(1, Math.round(Number(this.line.quantity) || 1) + delta);
    this.line.quantity = next;
    this.onQuantityChange();
  }

  setQuantity(value: number): void {
    this.line.quantity = Math.max(1, Math.round(Number(value) || 1));
    this.onQuantityChange();
  }

  // ── Display helpers ──────────────────────────────────────────────

  get lineTitle(): string {
    return (
      this.line.customName?.trim() ||
      this.product?.name ||
      `Línea ${this.lineIndex + 1}`
    );
  }

  get lineCollapsedDetail(): string {
    const qty = Math.max(1, Number(this.line.quantity) || 1);
    const parts = [`${qty} × ${this.money(this.unitPriceForLine)}`];
    if (isImpresion3DLine(this.line.serviceType)) {
      const breakdown = this.fdmBreakdown();
      if (breakdown) {
        parts.push(`Filamento ${this.money(breakdown.materialCost)}`);
        parts.push(
          `Impresión ${this.money(breakdown.energyCost + breakdown.machineCost)}`,
        );
      }
    } else if (isEstampadoLine(this.line.serviceType)) {
      const costs = this.estampadoCosts();
      parts.push(`Impresos ${this.money(costs.prints)}`);
      parts.push(`Insumos ${this.money(costs.supplies)}`);
      parts.push(`Plancha ${this.money(costs.press)}`);
    }
    return parts.join(' · ');
  }

  get serviceLabel(): string {
    if (isSupplyOrderLine(this.line.serviceType)) return 'Insumo';
    if (isThirdPartyService(this.line.serviceType)) return 'Servicio';
    return serviceTypeLabel(this.line.serviceType);
  }

  get isSupplyLine(): boolean {
    return isSupplyOrderLine(this.line.serviceType);
  }

  get isExtraLine(): boolean {
    return (
      isSupplyOrderLine(this.line.serviceType) ||
      isThirdPartyService(this.line.serviceType)
    );
  }

  get supplyOptions(): DbSelectOption[] {
    return sortAndDisambiguateOptions(
      this.supplies.filter(isCatalogInsumo).map((supply) => ({
        value: supply.id,
        label: supply.name,
      })),
      (o) => shortId(o.value),
    );
  }

  get selectedSupplyId(): string {
    return this.line.estampadoSupplies?.[0]?.supplyId ?? '';
  }

  get accentClass(): string {
    return `order-line--accent-${this.line.serviceType}`;
  }

  get productFieldLabel(): string {
    return this.line.serviceType === ServiceType.ESTAMPADO
      ? 'Impreso'
      : 'Producto';
  }

  servicePillModifier(type: ServiceType): string {
    return `service-pill--${type}`;
  }

  get productOptions(): DbSelectOption[] {
    const options = sortAndDisambiguateOptions(
      this.products
        .filter((p) => productMatchesServiceType(p, this.line.serviceType))
        .map((p) => ({
          value: p.id,
          label: productComponentSelectLabel(p),
        })),
      (o) => shortId(o.value),
    );

    if (
      isImpresion3DLine(this.line.serviceType) ||
      isEstampadoLine(this.line.serviceType)
    ) {
      options.unshift({
        value: '',
        label: 'Presupuesto manual (sin catálogo)',
      });
    }

    if (
      this.line.productId &&
      !options.some((o) => o.value === this.line.productId)
    ) {
      const current = this.products.find((p) => p.id === this.line.productId);
      if (current) {
        options.unshift({
          value: current.id,
          label: productComponentSelectLabel(current),
        });
      }
    }

    return options;
  }

  get impresoOptions(): DbSelectOption[] {
    const paperType = this.line.printPaperType;
    return this.impresos
      .filter((item) => !paperType || item.paperType === paperType)
      .map((item) => ({
        value: item.id,
        label: item.name,
      }));
  }

  get product(): Product | null {
    return this.line.productId
      ? (this.products.find((p) => p.id === this.line.productId) ?? null)
      : null;
  }

  get conceptError(): string {
    if (isLineBlank(this.line)) return '';
    return orderLineConceptError(this.line);
  }

  get quantityError(): string {
    if (isLineBlank(this.line)) return '';
    return orderLineQuantityError(this.line.quantity);
  }

  get unitPriceError(): string {
    if (!this.showErrors && !this.unitPriceTouched) return '';
    if (isLineBlank(this.line)) return '';
    return orderLineUnitPriceError(this.line);
  }

  get unitCost(): number {
    if (isThirdPartyService(this.line.serviceType)) {
      return Math.max(0, Number(this.line.unitCost) || 0);
    }
    if (isSupplyOrderLine(this.line.serviceType)) {
      return this.line.unitCost != null && Number(this.line.unitCost) >= 0
        ? Number(this.line.unitCost)
        : Number(this.line.unitPrice) || 0;
    }
    if (
      isEstampadoLine(this.line.serviceType) &&
      isEstampadoQuoteConfigured(this.line)
    ) {
      if (this.line.unitCost != null && this.line.unitCost > 0) {
        return this.line.unitCost;
      }
      const est = this.estampadoCosts();
      const fromBreakdown =
        est.prints +
        est.supplies +
        est.press +
        est.labor +
        est.errorMargin;
      if (fromBreakdown > 0) return fromBreakdown;
    }
    if (this.line.unitCost != null && this.line.unitCost >= 0) {
      return this.line.unitCost;
    }
    return this.productUnitCost();
  }

  /** Costo de la línea completa (costo unitario × cantidad, §16.6). */
  get unitCostFormatted(): string {
    const cost = Math.round(this.lineProfitView.cost);
    if (this.variant === 'quote' || isDesignService(this.line.serviceType)) {
      return this.plainAmount(cost);
    }
    return this.money(cost);
  }

  /** La línea en el formato de §16.6, con el precio que realmente se cobra. */
  get lineProfitInput(): LineProfitInput {
    const design = isDesignService(this.line.serviceType);
    const unitCost = design
      ? Math.max(Number(this.line.unitCost) || 0, 0)
      : this.unitCost;
    const price = linePreviewUnitPrice(
      this.line,
      this.wholesaleApplied,
      this.wholesaleDiscount,
      this.unitCost,
    );
    return toLineProfitInput(this.line, unitCost, price);
  }

  get lineProfitView(): { cost: number; percent: number | null; total: number; profit: number } {
    return lineProfit(this.lineProfitInput);
  }

  get percentEditable(): boolean {
    return isLinePercentEditable(this.lineProfitInput);
  }

  get profitHint(): string {
    const { profit } = this.lineProfitView;
    return profit < 0
      ? `pierde ${this.money(Math.abs(profit))}`
      : `gana ${this.money(profit)}`;
  }

  get profitNegative(): boolean {
    return this.lineProfitView.profit < 0;
  }

  onPercentCommit(percent: number | null): void {
    if (percent === null || !this.percentEditable) return;
    this.commitLineProfit(applyLinePercent(this.lineProfitInput, percent));
  }

  onTotalCommit(total: number | null): void {
    if (total === null) return;
    this.commitLineProfit(applyLineTotal(this.lineProfitInput, total));
  }

  private commitLineProfit(next: LineProfitInput): void {
    this.unitPriceTouched = true;
    writeLineProfitToLine(this.line, next);
    if (isDesignService(this.line.serviceType)) this.syncDesignPrintLine();
    this.emitChanged();
  }

  /** Texto de la fila plegable mobile (pedido / presupuesto). */
  get costFoldLabel(): string {
    if (!this.isCostCompositionReady) {
      return this.variant === 'quote'
        ? 'Completá la cotización'
        : 'Completá la composición del costo';
    }
    if (this.variant === 'quote') {
      const bits = this.quoteCostFoldBits;
      if (bits.length) {
        return `Cotización: ${bits.join(' · ')}`;
      }
      return `Cotización · ${this.unitCostFormatted} c/u`;
    }
    let label = `Composición del costo · ${this.unitCostFormatted} c/u`;
    if (this.lineMarginPercent != null) {
      label += ` · margen ${this.lineMarginPercent} %`;
    }
    return label;
  }

  private get quoteCostFoldBits(): string[] {
    const bits: string[] = [];
    if (isImpresion3DLine(this.line.serviceType)) {
      const grams = this.line.filaments?.length
        ? totalFdmFilamentGrams(this.line.filaments)
        : Number(this.line.grams) || 0;
      if (grams > 0) {
        bits.push(
          isResinQuoteLine(this.line, this.product ?? undefined)
            ? `${this.formatNumber(grams)} ml`
            : `${this.formatNumber(grams)} g`,
        );
      }
      const hours = Number(this.line.printTimeHours) || 0;
      if (hours > 0) bits.push(`${this.formatNumber(hours)} h`);
      const type = this.line.filamentType || this.line.filaments?.[0]?.filamentType;
      if (type) bits.push(filamentTypeDisplayLabel(String(type)));
      return bits;
    }
    if (isEstampadoLine(this.line.serviceType)) {
      const prints = this.line.estampadoPrints?.length ?? 0;
      if (prints > 0) bits.push(`${prints} impreso${prints === 1 ? '' : 's'}`);
      const hours = Number(this.line.budgetedHours) || 0;
      if (hours > 0) bits.push(`${this.formatNumber(hours)} h`);
      return bits;
    }
    if (isDesignService(this.line.serviceType)) {
      const hours = Number(this.line.budgetedHours) || 0;
      if (hours > 0) bits.push(`${this.formatNumber(hours)} h`);
      return bits;
    }
    return bits;
  }

  get unitCostHint(): string {
    if (this.unitCostEditable) {
      const qty = Math.max(1, Number(this.line.quantity) || 1);
      if (isThirdPartyService(this.line.serviceType) && !(this.unitCost > 0)) {
        return 'Si lo dejás en $0 la ganancia no es real';
      }
      return `× ${qty} = ${this.money(this.lineProfitView.cost)}`;
    }
    if (isDesignService(this.line.serviceType)) {
      return isGraphicDesignService(this.line.serviceType)
        ? 'Sin costo de material'
        : this.designCostHint;
    }
    const qty = Math.max(1, Number(this.line.quantity) || 1);
    return `${this.money(this.unitCost)} × ${qty}`;
  }

  /** Ayuda del total: precio unitario (en diseño, la ayuda propia del tipo). */
  get priceHint(): string {
    if (isDesignService(this.line.serviceType)) return this.designPriceHint;
    const unit = linePreviewUnitPrice(
      this.line,
      this.wholesaleApplied,
      this.wholesaleDiscount,
      this.unitCost,
    );
    return `precio unitario ${this.money(unit)}`;
  }

  get priceHintWarn(): boolean {
    if (isDesignService(this.line.serviceType) && this.designRateZeroWithoutPrice) {
      return true;
    }
    return this.isUnitPriceBelowCost;
  }

  get designUnitPrice(): number {
    return this.line.designUnitPrice ?? this.line.unitPrice;
  }

  get lineTotal(): number {
    return calculateLinePriceTotal(this.line);
  }

  get stockHint(): string | null {
    const product = this.products.find((p) => p.id === this.line.productId);
    return orderLineStockHint(
      this.line,
      product,
      this.products,
      this.ownReservedByProduct[this.line.productId ?? ''] ?? 0,
    );
  }

  get reservedNote(): string | null {
    const product = this.products.find((p) => p.id === this.line.productId);
    return orderLineReservedNote(
      this.line,
      product,
      this.ownReservedByProduct[this.line.productId ?? ''] ?? 0,
    );
  }

  get isUnitPriceManual(): boolean {
    return !!this.line.unitPriceManual;
  }

  get isUnitPriceBelowCost(): boolean {
    const cost = this.unitCost;
    if (!(cost > 0)) return false;
    const price = isDesignService(this.line.serviceType)
      ? this.designUnitPrice
      : Number(this.line.unitPrice) || 0;
    return price > 0 && price < cost;
  }

  get designCostHint(): string {
    const hours = Number(this.line.budgetedHours) || 0;
    const rateLabel = isGraphicDesignService(this.line.serviceType)
      ? 'tarifa de diseño'
      : 'tarifa de modelado';
    return `${this.formatNumber(hours)} h × ${rateLabel}`;
  }

  get designPriceHint(): string {
    if (this.designRateZeroWithoutPrice) {
      const rateLabel = isGraphicDesignService(this.line.serviceType)
        ? 'Tarifa de diseño'
        : 'Tarifa de modelado';
      return `${rateLabel} en $ 0: el sugerido no se calcula`;
    }
    return this.unitPriceAnnotation();
  }

  /**
   * La tarifa por hora está en 0 y el precio unitario no está cargado:
   * el sugerido no se puede calcular. Si el precio ya vino tipeado o del
   * costo en precio fijo, el aviso no aplica.
   */
  private get designRateZeroWithoutPrice(): boolean {
    return this.serviceRate <= 0 && !(this.editableUnitPrice > 0);
  }

  get suggestedUnitPriceHint(): string {
    return this.unitPriceAnnotation();
  }

  get unitPriceHint(): string {
    return this.catalogLineHint ?? this.unitPriceAnnotation();
  }

  /**
   * Línea de producto del catálogo sin precio manual: lista, descuento propio y
   * margen sobre el precio cobrado (no el «Calculado» por costo).
   */
  private get catalogLineHint(): string | null {
    const product = this.product;
    if (!product || this.line.unitPriceManual || this.isExtraLine) return null;
    if (!(Number(product.price) > 0)) return null;
    const parts = [`Precio de lista del catálogo ${this.money(Number(product.price))}`];
    if (hasProductDiscount(product)) {
      parts.push(`Descuento del producto ${productDiscountLabel(product, formatCurrencyArs)}`);
    }
    const margin = this.unitMarginPercent(Number(this.line.unitPrice) || 0);
    if (margin != null) {
      parts.push(`margen ${margin}%`);
    }
    return parts.join(' · ');
  }

  get fdmPricingHint(): string {
    if (this.isCatalogLocked) {
      return 'Costo calculado con los datos del producto (solo lectura).';
    }
    return 'Presupuesto calculado según configuración de costos y margen de Impresión 3D.';
  }

  get estampadoPricingHint(): string {
    if (this.isCatalogLocked) {
      return 'Costo calculado con los datos del producto (solo lectura).';
    }
    return 'Presupuesto calculado con insumos, impresos y bajadas + margen de Estampado.';
  }

  get serviceRate(): number {
    if (!this.generalSettings) return 0;
    if (isGraphicDesignService(this.line.serviceType)) {
      return this.generalSettings.graphicDesignRatePerHour ?? 0;
    }
    if (this.line.serviceType === ServiceType.MODELADO) {
      return this.generalSettings.modelingRatePerHour ?? 0;
    }
    return 0;
  }

  get isCatalogLocked(): boolean {
    return !!this.line.productId?.trim();
  }

  get usePlainCostPrefix(): boolean {
    return this.variant === 'quote' || this.isDesign();
  }

  get unitPriceForLine(): number {
    return isDesignService(this.line.serviceType)
      ? this.designUnitPrice
      : Number(this.line.unitPrice) || 0;
  }

  plainAmount(value: number): string {
    return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(
      Number(value) || 0,
    );
  }

  // ── Type / visibility ────────────────────────────────────────────

  isDesign(): boolean {
    return isDesignService(this.line.serviceType);
  }

  isGraphic(): boolean {
    return isGraphicDesignService(this.line.serviceType);
  }

  isEstampado(): boolean {
    return isEstampadoLine(this.line.serviceType);
  }

  isImpresion3D(): boolean {
    return isImpresion3DLine(this.line.serviceType);
  }

  showFdm(): boolean {
    return shouldShowFdmQuoteFields(this.line, this.product ?? undefined);
  }

  isResinProcess(): boolean {
    return isResinQuoteLine(this.line, this.product ?? undefined);
  }

  showEstampado(): boolean {
    return shouldShowEstampadoQuoteFields(this.line, this.product ?? undefined);
  }

  setPrintProcess(process: 'fdm' | 'resina'): void {
    if (this.line.productId?.trim()) return;
    if (this.line.printProcess === process) return;
    this.line.printProcess = process;
    if (process === 'resina') {
      this.line.filaments = undefined;
      this.line.filamentType = undefined;
      if (!this.line.resinType) {
        this.line.resinType = defaultPricedResinTypeCode(
          this.generalSettings,
          this.supplies,
        );
      }
      this.line.washMinutes ??= 0;
      this.line.cureMinutes ??= 0;
    } else {
      this.line.resinType = undefined;
      this.line.washMinutes = undefined;
      this.line.cureMinutes = undefined;
    }
    this.emitChanged();
    this.cdr.markForCheck();
  }

  // ── Mutations ────────────────────────────────────────────────────

  onConceptChange(value: string): void {
    this.line.customName = value;
    this.line.conceptManual = true;
    this.emitChanged();
  }

  onProductChange(productId: string): void {
    this.line.productId = productId ?? '';

    const product = this.line.productId
      ? this.products.find((p) => p.id === this.line.productId)
      : undefined;

    if (product && !this.line.conceptManual) {
      this.line.customName = product.name;
    }

    if (product?.type === ProductType.RESINA) {
      this.line.printProcess = 'resina';
      this.line.resinType = product.resinType;
      this.line.filaments = undefined;
      this.line.filamentType = undefined;
      this.line.washMinutes = Number(product.washMinutes) || 0;
      this.line.cureMinutes = Number(product.cureMinutes) || 0;
    } else if (product && isImpresion3DLine(this.line.serviceType)) {
      this.line.printProcess = 'fdm';
      this.line.resinType = undefined;
      this.line.washMinutes = undefined;
      this.line.cureMinutes = undefined;
    }

    if (!product) {
      this.line.unitPrice = 0;
      this.line.unitCost = undefined;
      if (isImpresion3DLine(this.line.serviceType) && !this.line.printProcess) {
        this.line.printProcess = 'fdm';
      }
      if (isEstampadoLine(this.line.serviceType)) {
        this.line.estampadoPrints ??= [];
        this.line.estampadoPressCycles ??= [];
        this.line.estampadoSupplies ??= [];
        this.syncEstampadoLine({ preservePrice: false });
      }
      if (isImpresion3DLine(this.line.serviceType)) {
        if (this.line.filaments?.length) {
          this.line.filaments = normalizeFdmFilaments(this.line.filaments);
        } else {
          this.quoteFilaments();
        }
        this.syncFdmLine({ preservePrice: false });
      }
      this.emitChanged();
      return;
    }

    applyProductSpecsToFdmLine(this.line, product, this.products);
    applyProductSpecsToEstampadoLine(this.line, product);
    if (isImpresion3DLine(this.line.serviceType)) {
      this.syncFdmLine({ preservePrice: false });
      this.applyCatalogListPrice(product);
      this.emitChanged();
      return;
    }
    if (isEstampadoLine(this.line.serviceType)) {
      this.syncEstampadoLine({ preservePrice: false });
      this.applyCatalogListPrice(product);
      this.emitChanged();
      return;
    }

    this.applyCatalogListPrice(product);
    this.emitChanged();
  }

  onUnitPriceChange(raw: number | string): void {
    const price = Number(raw) || 0;
    this.line.unitPrice = price;
    if (price !== 0) {
      this.line.unitPriceManual = true;
    } else {
      this.line.unitPriceManual = undefined;
    }
    if (isDesignService(this.line.serviceType)) {
      this.line.designUnitPrice = this.line.unitPrice;
    }
    this.emitChanged();
  }

  onDesignUnitPriceChange(raw: number | string): void {
    const price = Number(raw) || 0;
    this.line.designUnitPrice = price;
    this.line.unitPrice = price;
    if (price !== 0) {
      this.line.unitPriceManual = true;
    } else {
      this.line.unitPriceManual = undefined;
    }
    this.line.unitCost = this.designServiceCost();
    this.syncDesignPrintLine();
    this.emitChanged();
  }

  get editableUnitPrice(): number {
    return lineListUnitPrice(this.line);
  }

  /** Vista previa mayorista en la línea (misma fórmula que el backend). */
  get showWholesaleColumns(): boolean {
    return (
      this.wholesaleApplied &&
      wholesaleAppliesToService(this.line.serviceType, this.wholesaleDiscount)
    );
  }

  get showClosedPriceNote(): boolean {
    return (
      this.wholesaleApplied &&
      isDesignService(this.line.serviceType) &&
      !wholesaleAppliesToService(this.line.serviceType, this.wholesaleDiscount)
    );
  }

  get wholesaleUnitPricePreview(): number {
    // Precio manual: tal cual (sin descuento ni piso).
    if (this.line.unitPriceManual) return this.editableUnitPrice;
    return wholesalePriceFromList(
      this.editableUnitPrice,
      this.wholesaleDiscount.percent,
      this.unitCost,
    );
  }

  /** True si el piso (costo + 10 %) subió el precio mayorista de esta línea. */
  get wholesaleFloorApplied(): boolean {
    return (
      this.showWholesaleColumns &&
      lineWholesaleFloorApplied(
        this.line,
        this.wholesaleApplied,
        this.wholesaleDiscount,
        this.unitCost,
      )
    );
  }

  readonly wholesaleFloorNote = WHOLESALE_FLOOR_NOTE;

  /** «Descuento del producto −15 %» si la línea usa el precio de venta del catálogo. */
  get productDiscountNote(): string {
    const product = this.product;
    if (!product || this.line.unitPriceManual || this.isExtraLine) return '';
    if (!hasProductDiscount(product)) return '';
    return `Descuento del producto ${productDiscountLabel(product, formatCurrencyArs)}`;
  }

  get wholesaleLineTotalPreview(): number {
    const qty = Math.max(0, Number(this.line.quantity) || 0);
    return Math.round(this.wholesaleUnitPricePreview * qty);
  }

  get wholesaleMarginOnCostPercent(): number {
    return wholesaleMarginPercentOnCost(
      this.wholesaleUnitPricePreview,
      this.unitCost,
    );
  }

  get wholesaleUnitProfit(): number {
    return (
      Math.round(this.wholesaleUnitPricePreview) - Math.round(this.unitCost)
    );
  }

  get wholesaleMarginBelowArea(): boolean {
    if (!this.profitMargins) return false;
    const area = getMarginForService(this.line.serviceType, this.profitMargins);
    return isWholesaleMarginBelowArea(
      this.wholesaleUnitPricePreview,
      this.unitCost,
      area,
    );
  }

  get wholesaleMarginHint(): string {
    const margin = this.wholesaleMarginOnCostPercent;
    const profit = this.money(this.wholesaleUnitProfit);
    return `Margen por mayor ${margin}% · gana ${profit} / u`;
  }

  onEditableUnitPriceChange(raw: number | string): void {
    this.unitPriceTouched = true;
    // El usuario edita precio de lista; limpiar listUnitPrice para no descontar 2 veces.
    this.line.listUnitPrice = undefined;
    if (this.isDesign()) {
      this.onDesignUnitPriceChange(raw);
      return;
    }
    if (isThirdPartyService(this.line.serviceType)) {
      // §16.3: el costo copia el precio mientras esté vacío o igual al precio
      // anterior; editado a mano (o con el precio en 0) no se toca.
      const previousPrice = Number(this.line.unitPrice) || 0;
      const currentCost = Number(this.line.unitCost) || 0;
      const nextPrice = Number(raw) || 0;
      if (nextPrice > 0 && (currentCost === 0 || currentCost === previousPrice)) {
        this.line.unitCost = nextPrice;
      }
    }
    this.onUnitPriceChange(raw);
  }

  /** Servicios de un tercero e insumos: el costo unitario se carga a mano. */
  get unitCostEditable(): boolean {
    return (
      isThirdPartyService(this.line.serviceType) ||
      isSupplyOrderLine(this.line.serviceType)
    );
  }

  onUnitCostChange(raw: number | string): void {
    const digits = String(raw ?? '').replace(/\D/g, '');
    this.line.unitCost = digits ? Math.round(Number(digits)) : 0;
    this.emitChanged();
  }

  resetUnitPriceToSuggested(): void {
    this.line.unitPriceManual = undefined;

    if (isDesignService(this.line.serviceType)) {
      const suggested = this.calculatedUnitPrice();
      this.line.designUnitPrice = suggested;
      this.line.unitPrice = suggested;
      this.line.unitCost = this.designServiceCost();
      this.syncDesignPrintLine();
      this.emitChanged();
      return;
    }

    if (isImpresion3DLine(this.line.serviceType)) {
      this.syncFdmLine({ preservePrice: false });
      const product = this.product ?? undefined;
      if (product) this.applyCatalogListPrice(product);
      this.emitChanged();
      return;
    }

    if (isEstampadoLine(this.line.serviceType)) {
      this.syncEstampadoLine({ preservePrice: false });
      const product = this.product ?? undefined;
      if (product) this.applyCatalogListPrice(product);
    }
    this.emitChanged();
  }

  /** Cambia al aplicar un .3mf: recrea el desglose, que es OnPush sobre la misma línea. */
  import3mfVersion = 0;

  get has3dPrintData(): boolean {
    return (
      (Number(this.line.grams) || 0) > 0 ||
      (Number(this.line.printTimeHours) || 0) > 0
    );
  }

  /** Completa la línea a medida con los datos del .3mf (§30.1). */
  on3mfApplied(data: OrderLine3mfData): void {
    if (this.line.productId?.trim()) return;
    this.line.printProcess = 'fdm';
    this.line.filaments = data.filaments;
    this.line.filamentType = data.filaments[0]?.filamentType;
    this.line.grams = totalFdmFilamentGrams(data.filaments);
    this.line.printTimeHours = data.printTimeHours ?? 0;
    this.import3mfVersion++;
    // Con datos completos el desglose se contrae: se deja abierto para ver las placas.
    this.costCompositionExpandedOverride = true;
    this.onFdmQuoteChange();
    this.cdr.markForCheck();
  }

  onFdmQuoteChange(): void {
    this.syncFdmLine({ preservePrice: !!this.line.unitPriceManual });
    this.onCatalogPackagingEdited();
    this.emitChanged();
  }

  onEstampadoQuoteChange(): void {
    this.syncEstampadoLine({ preservePrice: !!this.line.unitPriceManual });
    this.onCatalogPackagingEdited();
    this.emitChanged();
  }

  onDesignCompositionChanged(): void {
    this.syncDesignPrintLine();
    this.emitChanged();
  }

  onLinkPrintFromComposition(checked: boolean): void {
    this.linkPrintChange.emit(checked);
    this.emitChanged();
  }

  onIncludesPrintChange(checked: boolean): void {
    this.line.includesPrint = checked;
    if (checked) {
      this.line.designUnitPrice ??= this.line.unitPrice;
      this.line.printPaperType ??= PaperType.DTF;
      this.line.printImpresoId ??= '';
    } else {
      this.line.unitPrice = this.line.designUnitPrice ?? this.line.unitPrice;
      this.line.printPaperType = undefined;
      this.line.printWidthCm = undefined;
      this.line.printLengthCm = undefined;
      this.line.printImpresoId = undefined;
      this.line.printUnitCost = undefined;
      this.line.printUnitPrice = undefined;
    }
    this.syncDesignPrintLine();
    this.emitChanged();
  }

  onPrintPaperTypeChange(): void {
    this.line.printImpresoId = '';
    this.syncDesignPrintLine();
    this.emitChanged();
  }

  onPrintImpresoChange(): void {
    applyImpresoToDesignLine(this.line, this.impresos);
    this.syncDesignPrintLine();
    this.emitChanged();
  }

  onPrintDimensionsChange(): void {
    this.line.printImpresoId = '';
    this.syncDesignPrintLine();
    this.emitChanged();
  }

  onQuantityChange(): void {
    if (isSupplyOrderLine(this.line.serviceType)) {
      const entry = this.line.estampadoSupplies?.[0];
      if (entry) {
        entry.quantity = Math.max(1, Number(this.line.quantity) || 1);
      }
    }
    this.emitChanged();
  }

  onSupplySelected(supplyId: string): void {
    const supply = this.supplies.find((item) => item.id === supplyId);
    const quantity = Math.max(1, Number(this.line.quantity) || 1);
    this.line.estampadoSupplies = supply
      ? [
          {
            id: this.line.estampadoSupplies?.[0]?.id || `insumo-${this.lineIndex}`,
            supplyId: supply.id,
            quantity,
          },
        ]
      : [];
    this.line.customName = supply?.name ?? '';
    const unit = Number(supply?.unitPrice) || 0;
    this.line.unitPrice = unit;
    this.line.unitCost = unit;
    this.line.unitPriceManual = undefined;
    this.emitChanged();
  }

  onThirdPartyDetailChange(value: string): void {
    this.line.laborNote = value;
    this.emitChanged();
  }

  setLineService(serviceType: ServiceType): void {
    if (this.line.serviceType === serviceType) return;

    if (!this.lineHasResettableData()) {
      this.applyLineService(serviceType);
      return;
    }

    this.formDialogs
      .openConfirm({
        title: 'Cambiar servicio',
        message: this.serviceChangeConfirmMessage(serviceType),
        confirmLabel: 'Cambiar servicio',
        cancelLabel: 'Cancelar',
        confirmVariant: 'primary',
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.applyLineService(serviceType);
      });
  }

  // ── Private: service change ──────────────────────────────────────

  private applyLineService(serviceType: ServiceType): void {
    const hadLinkPrint = !!this.line.linkPrint;
    this.line.serviceType = serviceType;
    this.onLineServiceChange();
    if (hadLinkPrint) {
      this.linkPrintChange.emit(false);
    }
    this.emitChanged();
  }

  private onLineServiceChange(): void {
    this.line.productId = isDesignService(this.line.serviceType) ? undefined : '';
    this.line.customName = isDesignService(this.line.serviceType) ? '' : undefined;
    this.line.conceptManual = undefined;
    this.line.unitPriceManual = undefined;
    this.line.unitCost = isDesignService(this.line.serviceType) ? 0 : undefined;
    this.line.unitPrice = 0;
    this.line.budgetedHours = isDesignService(this.line.serviceType) ? 0 : undefined;
    this.line.printTimeHours = undefined;
    this.line.grams = undefined;
    this.line.filamentType = undefined;
    this.line.estampadoPrints = isEstampadoLine(this.line.serviceType)
      ? []
      : undefined;
    this.line.estampadoPressCycles = isEstampadoLine(this.line.serviceType)
      ? []
      : undefined;
    this.line.estampadoSupplies = isEstampadoLine(this.line.serviceType)
      ? []
      : undefined;
    if (!isGraphicDesignService(this.line.serviceType)) {
      this.line.includesPrint = false;
      this.line.printPaperType = undefined;
      this.line.printWidthCm = undefined;
      this.line.printLengthCm = undefined;
      this.line.printImpresoId = undefined;
      this.line.printUnitCost = undefined;
      this.line.printUnitPrice = undefined;
    }
    this.line.packagingSupplies = undefined;
    this.line.designUnitPrice = undefined;
    this.line.filaments = undefined;
    this.line.workTimeHours = undefined;
    this.line.laborNote = undefined;
    this.line.workKind = undefined;
    this.line.deliverables = undefined;
    this.line.includesRevisions = undefined;
    this.line.needsClientProduct = undefined;
    this.line.linkPrint = undefined;
    if (isDesignService(this.line.serviceType)) {
      this.line.chargeMode = 'hours';
      this.applyDesignBudget();
    } else {
      this.line.chargeMode = undefined;
    }
  }

  private lineHasResettableData(): boolean {
    const line = this.line;
    if (line.productId?.trim()) return true;
    if (line.customName?.trim()) return true;
    if ((Number(line.unitPrice) || 0) > 0) return true;
    if ((Number(line.unitCost) || 0) > 0) return true;
    if ((Number(line.designUnitPrice) || 0) > 0) return true;
    if ((Number(line.budgetedHours) || 0) > 0) return true;
    if ((Number(line.printTimeHours) || 0) > 0) return true;
    if ((Number(line.grams) || 0) > 0) return true;
    if ((Number(line.workTimeHours) || 0) > 0) return true;
    if (line.laborNote?.trim()) return true;
    if (line.workKind?.trim()) return true;
    if (line.deliverables?.length) return true;
    if (line.includesPrint) return true;
    if (line.includesRevisions) return true;
    if (line.needsClientProduct) return true;
    if (line.linkPrint) return true;
    if (line.filaments?.some((f) => (Number(f.grams) || 0) > 0)) return true;
    if (
      line.estampadoPrints?.some(
        (p) =>
          (Number(p.widthCm) || 0) > 0 ||
          (Number(p.lengthCm) || 0) > 0 ||
          (Number(p.heightCm) || 0) > 0 ||
          (Number(p.quantity) || 0) > 1 ||
          !!p.impresoId,
      )
    ) {
      return true;
    }
    if (
      line.estampadoPressCycles?.some(
        (c) =>
          (Number(c.pressMinutes) || 0) > 0 || (Number(c.bajadas) || 0) > 0,
      )
    ) {
      return true;
    }
    if (
      line.estampadoSupplies?.some(
        (s) => !!s.supplyId || (Number(s.quantity) || 0) > 0,
      )
    ) {
      return true;
    }
    return false;
  }

  private serviceChangeConfirmMessage(next: ServiceType): string {
    const line = this.line;
    const lost: string[] = [];
    if (line.productId?.trim() || line.customName?.trim()) {
      lost.push('concepto o producto');
    }
    if (
      (Number(line.grams) || 0) > 0 ||
      line.filaments?.some((f) => (Number(f.grams) || 0) > 0)
    ) {
      lost.push('gramos y materiales');
    }
    if ((Number(line.printTimeHours) || 0) > 0) {
      lost.push('horas de impresión');
    }
    if ((Number(line.workTimeHours) || 0) > 0 || line.laborNote?.trim()) {
      lost.push('mano de obra');
    }
    if ((Number(line.budgetedHours) || 0) > 0) {
      lost.push('horas presupuestadas');
    }
    const hasEstampadoData =
      line.estampadoPrints?.some(
        (p) =>
          (Number(p.widthCm) || 0) > 0 ||
          (Number(p.lengthCm) || 0) > 0 ||
          (Number(p.heightCm) || 0) > 0 ||
          (Number(p.quantity) || 0) > 1 ||
          !!p.impresoId,
      ) ||
      line.estampadoPressCycles?.some(
        (c) =>
          (Number(c.pressMinutes) || 0) > 0 || (Number(c.bajadas) || 0) > 0,
      ) ||
      line.estampadoSupplies?.some(
        (s) => !!s.supplyId || (Number(s.quantity) || 0) > 0,
      );
    if (hasEstampadoData) {
      lost.push('medidas e insumos de estampado');
    }
    if (
      line.workKind?.trim() ||
      line.deliverables?.length ||
      line.includesPrint ||
      line.includesRevisions ||
      line.needsClientProduct
    ) {
      lost.push('detalle de diseño o modelado');
    }
    if (
      (Number(line.unitPrice) || 0) > 0 ||
      (Number(line.designUnitPrice) || 0) > 0
    ) {
      lost.push('precio');
    }

    const detail =
      lost.length > 0
        ? ` Se van a borrar: ${lost.join(', ')}.`
        : ' Se van a borrar los datos cargados en esta línea.';

    return `Al cambiar a «${serviceTypeLabel(next)}» la línea se reinicia.${detail} ¿Continuar?`;
  }

  // ── Private: pricing / sync ──────────────────────────────────────

  private applyCatalogListPrice(product: Product): void {
    // Precio de venta del producto: lista − descuento propio (§16.1.2).
    if (Number(product.price) > 0) {
      this.line.unitPrice = productSalePrice(product);
      this.line.unitPriceManual = undefined;
    }
    if (Number(product.cost) > 0) {
      this.line.unitCost = product.cost;
    }
    // El precio del producto trae su packaging: se ajusta por lo que la línea cambió.
    this.shiftCatalogPackaging(this.productPackagingLines(product));
  }

  private packagingValueOf(
    lines: OrderLineDraft['packagingSupplies'],
  ): number {
    return supplyLinesValue(lines, (id) => {
      const supply = this.supplies.find((item) => item.id === id);
      return supply ? Number(supply.unitPrice) || 0 : 0;
    });
  }

  private productPackagingLines(product: Product) {
    return product.packagingSupplies ?? [];
  }

  /**
   * Línea de catálogo: sumar al costo y al precio la diferencia entre su
   * packaging actual y el `from` (valor × 1,25 en el precio, §27.2-§27.3).
   * El precio manual no se toca. Deja el packaging actual como base.
   */
  private shiftCatalogPackaging(
    from: OrderLineDraft['packagingSupplies'],
  ): void {
    const current = this.line.packagingSupplies ?? [];
    const fromValue = this.packagingValueOf(from);
    const nowValue = this.packagingValueOf(current);
    if (fromValue !== nowValue) {
      if (this.line.unitCost != null) {
        this.line.unitCost = Math.max(
          0,
          Number(this.line.unitCost) + nowValue - fromValue,
        );
      }
      // Producto con precio fijo: el fijo es final, el packaging solo mueve el costo (§16.1.1).
      const fixedPrice =
        Number(
          this.products.find((p) => p.id === this.line.productId)
            ?.suggestedPrice,
        ) > 0;
      if (!this.line.unitPriceManual && !fixedPrice) {
        this.line.unitPrice = Math.max(
          0,
          (Number(this.line.unitPrice) || 0) +
            packagingPriceFromValue(nowValue) -
            packagingPriceFromValue(fromValue),
        );
      }
    }
    this.packagingBaseline = structuredClone(current);
  }

  /** Cambió el packaging de una línea de catálogo: ajusta costo y precio. */
  private onCatalogPackagingEdited(): void {
    if (!this.line.productId?.trim()) return;
    this.shiftCatalogPackaging(this.packagingBaseline);
  }

  quoteFilaments(): FdmFilamentLine[] {
    if (!this.line.filaments?.length) {
      const restored = normalizeFdmFilaments(undefined, {
        grams: this.line.grams,
        filamentType: this.line.filamentType,
      });
      this.line.filaments = restored.length
        ? restored
        : [createEmptyFdmFilamentLine(this.line.filamentType ?? FilamentType.PLA)];
    }
    return this.line.filaments;
  }

  private calculatedUnitPrice(): number {
    if (!this.profitMargins) return 0;
    const cost = this.unitCost;
    if (!(cost > 0)) return 0;
    if (isDesignService(this.line.serviceType)) {
      return priceFromCostAndMargin(cost, this.designMarginFor());
    }
    const margin = isEstampadoLine(this.line.serviceType)
      ? estampadoMargin(this.profitMargins)
      : impresion3DMargin(this.profitMargins);
    // La mano de obra no lleva margen.
    const labor = Math.round(
      (Number(this.line.workTimeHours) || 0) *
        (Number(this.generalSettings?.laborCostPerHour) || 0),
    );
    const percent = this.errorMarginPercent;
    // El margen de error del proceso tampoco lleva margen (§16.1.1, 2026-12-11).
    const processError = this.quoteProcessErrorCost();
    // El packaging tampoco lleva margen: costo = valor, precio = valor × 1,25 (§27.2).
    const packagingValue = this.packagingValueOf(this.line.packagingSupplies);
    const packagingPrice = packagingPriceFromValue(packagingValue);
    // Los insumos no llevan el margen del área (§16.3): se extraen del costo antes de aplicar
    // el margen, y se suman al precio con su propia fórmula (valor × 2 + error).
    if (isEstampadoLine(this.line.serviceType) && isEstampadoQuoteConfigured(this.line)) {
      const supplyValue = this.estampadoCosts().supplies;
      if (supplyValue > 0) {
        const supplyError = supplyErrorFromValue(supplyValue, percent);
        const processCost = cost - supplyValue - supplyError - packagingValue;
        return (
          priceFromCostAndMargin(
            Math.max(0, processCost),
            margin,
            labor,
            processError,
          ) +
          supplyPriceFromValue(supplyValue, percent) +
          packagingPrice
        );
      }
    }
    if (isImpresion3DLine(this.line.serviceType)) {
      const supplyLines = lineSuppliesForDisplay(this.line, this.product);
      const supplyValue = supplyLinesValue(supplyLines, (id) => {
        const supply = this.supplies.find((s) => s.id === id);
        return supply ? Number(supply.unitPrice) || 0 : 0;
      });
      if (supplyValue > 0) {
        const supplyError = supplyErrorFromValue(supplyValue, percent);
        const processCost = cost - supplyValue - supplyError - packagingValue;
        return (
          priceFromCostAndMargin(
            Math.max(0, processCost),
            margin,
            labor,
            processError,
          ) +
          supplyPriceFromValue(supplyValue, percent) +
          packagingPrice
        );
      }
    }
    return (
      priceFromCostAndMargin(
        Math.max(0, cost - packagingValue),
        margin,
        labor,
        processError,
      ) + packagingPrice
    );
  }

  private unitPriceAnnotation(): string {
    const calculated = this.calculatedUnitPrice();
    const calculatedLabel =
      calculated > 0
        ? `Calculado ${this.money(calculated)}`
        : this.profitMargins
          ? 'Sin precio calculado aún'
          : 'Cargando Ajustes…';

    const price = isDesignService(this.line.serviceType)
      ? this.designUnitPrice
      : Number(this.line.unitPrice) || 0;
    const marginPercent = this.unitMarginPercent(price);

    if (marginPercent != null && marginPercent < 0) {
      return this.line.unitPriceManual
        ? `${calculatedLabel} · precio manual · margen ${marginPercent}%`
        : `${calculatedLabel} · margen ${marginPercent}%`;
    }

    if (this.line.unitPriceManual) {
      return `${calculatedLabel} · precio manual`;
    }

    if (!this.profitMargins) return calculatedLabel;

    if (marginPercent != null) {
      return `${calculatedLabel} · margen ${marginPercent}%`;
    }

    if (
      isEstampadoLine(this.line.serviceType) ||
      isImpresion3DLine(this.line.serviceType)
    ) {
      const margin = isEstampadoLine(this.line.serviceType)
        ? estampadoMargin(this.profitMargins)
        : impresion3DMargin(this.profitMargins);
      return calculated > 0
        ? `${calculatedLabel} (costo + ${margin}%)`
        : calculatedLabel;
    }

    return calculatedLabel;
  }

  private get errorMarginPercent(): number {
    return Math.min(
      Math.max(Number(this.generalSettings?.errorMarginPercent) || 0, 0),
      100,
    );
  }

  /**
   * Margen de error del proceso de la línea cotizada (material, purga, luz y
   * máquina; sin el de los insumos). Va al precio sin el margen del área.
   */
  private quoteProcessErrorCost(): number {
    if (isImpresion3DLine(this.line.serviceType)) {
      return this.fdmBreakdown()?.errorMarginCost ?? 0;
    }
    if (
      isEstampadoLine(this.line.serviceType) &&
      isEstampadoQuoteConfigured(this.line)
    ) {
      return this.estampadoCosts().processError;
    }
    return 0;
  }

  private isResinProductLine(): boolean {
    return isResinQuoteLine(this.line, this.product ?? undefined);
  }

  private fdmBreakdown(): CostBreakdown | null {
    if (!this.generalSettings) return null;
    const product = this.product ?? undefined;
    const isResin = this.isResinProductLine();
    const resinType =
      product && 'resinType' in product && product.resinType
        ? product.resinType
        : this.line.resinType;
    const resinReady =
      isResin &&
      !!resinType &&
      ((Number(this.line.grams) || 0) > 0 ||
        (Number(this.line.printTimeHours) || 0) > 0);
    if (!isResin && !isFdmQuoteConfigured(this.line)) return null;
    if (isResin && !resinReady) return null;

    const filamentsForQuote = isResin
      ? undefined
      : (this.line.filaments ?? []).map((row) => ({ ...row, brand: undefined }));

    return this.costCalculator.calculateCost(
      {
        type: isResin ? ProductType.RESINA : ProductType.FDM,
        grams: Number(this.line.grams) || 0,
        printTimeHours: Number(this.line.printTimeHours) || 0,
        workTimeHours: Number(this.line.workTimeHours) || 0,
        filamentType: isResin
          ? undefined
          : (this.line.filamentType as FilamentType),
        filaments: filamentsForQuote?.length ? filamentsForQuote : undefined,
        brand:
          isResin && product && 'brand' in product ? product.brand : undefined,
        resinType: isResin ? resinType : undefined,
        washMinutes: isResin
          ? resolveOrderQuoteWashMinutes(this.line, product)
          : undefined,
        cureMinutes: isResin
          ? resolveOrderQuoteCureMinutes(this.line, product)
          : undefined,
      },
      {
        settings: this.generalSettings,
        supplies: this.supplies.length ? this.supplies : undefined,
      },
    );
  }

  private estampadoCosts(): {
    prints: number;
    supplies: number;
    press: number;
    labor: number;
    errorMargin: number;
    /** Error del proceso solo (sin el de los insumos). */
    processError: number;
    pressMinutes: number;
    energy: number;
    machine: number;
  } {
    const settings = this.generalSettings;
    const pressMinutes = totalEstampadoPressMinutes(
      this.line.estampadoPressCycles,
    );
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
    const prints = normalizeEstampadoPrints(this.line.estampadoPrints).reduce(
      (sum, print) => {
        const dims = resolvePrintDimensions(print, (id) =>
          this.impresos.find((item) => item.id === id),
        );
        if (!dims) return sum;
        return (
          sum +
          this.costCalculator.calculateImpresoPaperCost(
            settings,
            dims.paperType,
            dims.widthCm,
            dims.heightCm,
          ) *
            printQuantity(print)
        );
      },
      0,
    );
    const supplies = normalizeEstampadoSupplies(
      this.line.estampadoSupplies,
    ).reduce((sum, entry) => {
      const supply = this.supplies.find((item) => item.id === entry.supplyId);
      return supply
        ? sum + (Number(supply.unitPrice) || 0) * (Number(entry.quantity) || 0)
        : sum;
    }, 0);
    const overhead = calculateMachineOverhead(settings, ProductType.ESTAMPADO, {
      printTimeHours: 0,
      pressMinutes,
    });
    const labor = Math.round(
      (Number(this.line.workTimeHours) || 0) *
        (Number(settings.laborCostPerHour) || 0),
    );
    const percent = this.errorMarginPercent;
    const suppliesRounded = Math.round(supplies);
    const processError = percent
      ? Math.round(
          (prints + overhead.energyCost + overhead.machineCost) *
            (percent / 100),
        )
      : 0;
    return {
      prints: Math.round(prints),
      supplies: suppliesRounded,
      press: overhead.energyCost + overhead.machineCost,
      labor,
      errorMargin:
        processError + supplyErrorFromValue(suppliesRounded, percent),
      processError,
      pressMinutes,
      energy: overhead.energyCost,
      machine: overhead.machineCost,
    };
  }

  private productUnitCost(): number {
    const product = this.products.find((p) => p.id === this.line.productId);
    return resolveProductUnitCost(product, this.products, new Set(), {
      laborCostPerHour: this.generalSettings?.laborCostPerHour,
      supplyUnitPrice: (id) =>
        Number(this.supplies.find((item) => item.id === id)?.unitPrice) || 0,
      errorMarginPercent: this.generalSettings?.errorMarginPercent,
    });
  }

  private chargeModeFor(): 'hours' | 'fixed' {
    if (this.line.chargeMode) return this.line.chargeMode;
    return 'hours';
  }

  private designMarginFor(): number {
    if (!this.profitMargins) return 0;
    return getMarginForService(this.line.serviceType, this.profitMargins);
  }

  private designServiceCost(): number {
    if (this.chargeModeFor() === 'fixed') {
      return Math.max(0, Math.round(Number(this.line.unitCost) || 0));
    }
    const hours = Math.max(0, Number(this.line.budgetedHours) || 0);
    return Math.round(this.serviceRate * hours);
  }

  private applyDesignBudget(): void {
    if (!this.profitMargins) return;
    const hours = Math.max(0, Number(this.line.budgetedHours) || 0);
    this.line.budgetedHours = hours;
    const cost = this.designServiceCost();
    this.line.unitCost = cost;
    const price = priceFromCostAndMargin(cost, this.designMarginFor());
    this.line.unitPrice = price;
    this.line.designUnitPrice = price;
    this.syncDesignPrintLine();
  }

  private syncFdmLine(options?: {
    preservePrice?: boolean;
    preserveCost?: boolean;
  }): void {
    if (!this.generalSettings || !this.profitMargins) return;

    const product = this.product ?? undefined;
    const isResin = this.isResinProductLine();
    const resinType =
      product && 'resinType' in product && product.resinType
        ? product.resinType
        : this.line.resinType;
    const resinConfigured =
      isResin &&
      isResinQuoteConfigured({
        ...this.line,
        resinType,
        printProcess: isResin ? 'resina' : this.line.printProcess,
      });
    const configured =
      (!isResin && isFdmQuoteConfigured(this.line)) || resinConfigured;
    const hasSupplies = lineHasCatalogSupplies(this.line);

    if (configured || hasSupplies) {
      syncFdmQuotePricing(
        this.line,
        this.generalSettings,
        this.costCalculator,
        impresion3DMargin(this.profitMargins),
        {
          ...options,
          preservePrice: options?.preservePrice || !!this.line.unitPriceManual,
          preserveCost: options?.preserveCost,
          supplies: this.supplies,
          productType: isResin
            ? ProductType.RESINA
            : product?.type === ProductType.FDM ||
                product?.type === ProductType.COMBO
              ? product.type
              : ProductType.FDM,
          brand:
            isResin && product && 'brand' in product
              ? product.brand
              : undefined,
          resinType: isResin ? resinType : undefined,
          washMinutes: isResin
            ? resolveOrderQuoteWashMinutes(this.line, product)
            : undefined,
          cureMinutes: isResin
            ? resolveOrderQuoteCureMinutes(this.line, product)
            : undefined,
        },
      );
      return;
    }

    const keepCost =
      options?.preserveCost &&
      this.line.unitCost != null &&
      Number.isFinite(Number(this.line.unitCost));
    const keepPrice = options?.preservePrice || !!this.line.unitPriceManual;
    if (!keepCost) {
      if (product && Number(product.cost) > 0) {
        this.line.unitCost = product.cost;
      } else if (!keepPrice) {
        this.line.unitCost = 0;
      }
    }
    if (!keepPrice) {
      if (product && Number(product.price) > 0) {
        this.line.unitPrice = productSalePrice(product);
      } else {
        this.line.unitPrice = 0;
      }
    }
  }

  private syncEstampadoLine(options?: {
    preservePrice?: boolean;
    preserveCost?: boolean;
  }): void {
    if (!this.generalSettings || !this.profitMargins) return;

    if (isEstampadoQuoteConfigured(this.line)) {
      syncEstampadoQuotePricing(
        this.line,
        this.generalSettings,
        this.costCalculator,
        estampadoMargin(this.profitMargins),
        {
          ...options,
          preservePrice: options?.preservePrice || !!this.line.unitPriceManual,
          preserveCost: options?.preserveCost,
          supplies: this.supplies,
          impresos: this.impresos,
        },
      );
      return;
    }

    const keepCost =
      options?.preserveCost &&
      this.line.unitCost != null &&
      Number.isFinite(Number(this.line.unitCost));
    const keepPrice = options?.preservePrice || !!this.line.unitPriceManual;
    if (!keepCost) {
      const product = this.product ?? undefined;
      if (product && Number(product.cost) > 0) {
        this.line.unitCost = product.cost;
      } else if (!keepPrice) {
        this.line.unitCost = 0;
      }
    }
    if (!keepPrice) {
      const product = this.product ?? undefined;
      if (product && Number(product.price) > 0) {
        this.line.unitPrice = productSalePrice(product);
      } else {
        this.line.unitPrice = 0;
      }
    }
  }

  private syncDesignPrintLine(): void {
    if (!this.generalSettings || !this.line.includesPrint) {
      if (!this.line.includesPrint) {
        this.line.unitPrice = this.line.designUnitPrice ?? this.line.unitPrice;
      }
      return;
    }
    syncDesignPrintPricing(this.line, this.generalSettings);
  }

  private money(value: number): string {
    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
    }).format(Number(value) || 0);
  }

  private formatNumber(value: number): string {
    return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(
      Number(value) || 0,
    );
  }

  /** Para cuando otra parte del form (el resumen) cambió la línea. */
  refresh(): void {
    this.syncMarginBase();
    this.cdr.markForCheck();
  }

  private emitChanged(): void {
    this.syncMarginBase();
    this.changed.emit();
    this.cdr.markForCheck();
  }
}
