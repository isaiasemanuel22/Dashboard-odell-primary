import { formatDuration } from '../../../shared/utils/duration.util';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  EMPTY,
  catchError,
  finalize,
  map,
  of,
  startWith,
  switchMap,
} from 'rxjs';
import {
  Category,
  ColorConfig,
  CostBreakdown,
  GeneralSettings,
  Product,
  Product3D,
  ProductAttachment,
  EstampadoSupplyLine,
  ProductEstampado,
  ProductType,
  ProductStockOverview,
  ServiceProfitMargins,
  WholesaleDiscountSettings,
  isProduct3D,
} from '../../../core/models';
import { RealtimeEvent } from '../../../core/models/realtime.model';
import { MediaUploadService } from '../../../core/services/media-upload.service';
import { ProductCatalogService } from '../../../core/services/product-catalog.service';
import { ProductCostCalculationService } from '../../../core/services/product-cost-calculation.service';
import { ProductsService } from '../../../core/services/products.service';
import { RealtimeCatalogSyncService } from '../../../core/services/realtime-catalog-sync.service';
import { RealtimeService } from '../../../core/services/realtime.service';
import { saleLineStock } from '../../../shared/utils/sale-variant-stock.util';
import { SaleCartService } from '../../../core/services/sale-cart.service';
import type { Characteristic, LineCharacteristic } from '../../../core/models';
import { CharacteristicsService } from '../../../core/services/characteristics.service';
import { SettingsService } from '../../../core/services/settings.service';
import { productStockOverview } from '../../../shared/utils/stock.helpers';
import { ProductDetailEstampadoComponent } from './product-detail-estampado/product-detail-estampado.component';
import { ProductDetailProductionComponent } from './product-detail-production/product-detail-production.component';
import {
  DbAttachmentUploadComponent,
  DbAttachmentUploadFn,
  DbButtonComponent,
  DbSkeletonComponent,
  DbStateMessageComponent,
  MobileBarComponent,
  MobileCollapsibleComponent,
  MobileDockComponent,
  MobileSheetComponent,
  ProductBadgesComponent,
  ProductComponentsTableComponent,
  ProductImageCarouselComponent,
  ProductPricingComponent,
  type MobileDockAction,
} from '@general-components';
import { normalizeProductAttachments } from '../../../shared/utils/product-attachment.helpers';
import { FormDialogService } from '../../../modals/public-api';
import { extractApiErrorMessage } from '../../../shared/utils/api-error';
import {
  isFixedPriceProduct,
  productProcessMarginRounded,
  totalMarginPercentRounded,
} from '../../../shared/utils/product-margin.util';
import { resolveProductLaborCost } from '../../../shared/utils/product-labor.util';
import {
  isProductPublished,
  normalizeProductComponents,
  getComponentLinePrice,
  pieceCostWithoutPackaging,
  productPackagingValue,
  resolveCategoryNames,
  resolveProductGrams,
  resolveProductPrintTimeHours,
  resolveProductWorkTimeHours,
} from '../../../shared/utils/product.helpers';
import {
  DEFAULT_PROFIT_MARGINS,
  getMarginForProductType,
  normalizeProfitMargins,
} from '../../../shared/utils/pricing.util';
import {
  DEFAULT_WHOLESALE_DISCOUNT,
  normalizeWholesaleDiscount,
  WHOLESALE_FLOOR_NOTE,
  wholesaleFloorApplied,
  wholesalePriceFromList,
} from '../../../shared/utils/wholesale-example.util';
import { resolveProfitArea } from '../../../shared/utils/profit-area.util';
import {
  CurrencyArsPipe,
  DateShortPipe,
  ProductTypeLabelPipe,
} from '../../../shared/pipes/labels.pipe';
import { Store } from '@ngrx/store';
import { selectSupplies } from '../../../store/supplies/supplies.selectors';
import { selectImpresos } from '../../../store/impresos/impresos.selectors';
import { SuppliesFacade } from '../../../store/supplies/supplies.facade';
import { ImpresosService } from '../../../core/services/impresos.service';
import {
  normalizeEstampadoSupplies,
} from '../../../shared/utils/estampado.helpers';
import { formatCurrencyArs } from '../../../shared/utils/currency-ars.util';
import {
  supplyLinesCost,
  supplyLinesValue,
} from '../../../shared/utils/supply-line-value.util';
import {
  PriceRowChild,
  PriceRowPiece,
  PriceRowsInput,
  PriceRowsResult,
  buildPriceRows,
} from '../../../shared/utils/product-price-rows.util';
import { CostPendingTagComponent } from '../../../components/cost-pending-tag/cost-pending-tag.component';
import { PriceItemsTableComponent } from '../../../components/price-items-table/price-items-table.component';
import {
  hasProductDiscount,
  productDiscountLabel,
  productSalePrice,
} from '../../../shared/utils/product-discount.util';
import { UserAccessService } from '../../../core/services/user-access.service';
import {
  TiendanubeAction,
  TiendanubeActionItem,
  TiendanubePublicationService,
} from '../../../core/services/tiendanube-publication.service';
import {
  TiendanubeErrorNoticeComponent,
  TiendanubeTagComponent,
} from '../../../components/tiendanube-tag/tiendanube-tag.component';
import { supplyLineName } from '../../../shared/utils/supply-choice.util';
import {
  hasPriceRange,
  hasVariants,
  variantMinPrice,
} from '../../../shared/utils/product-variants.util';
import { ProductDetailVariantsComponent } from './product-detail-variants/product-detail-variants.component';

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    CurrencyArsPipe,
    DateShortPipe,
    ProductTypeLabelPipe,
    DbButtonComponent,
    DbAttachmentUploadComponent,
    DbSkeletonComponent,
    DbStateMessageComponent,
    MobileBarComponent,
    MobileCollapsibleComponent,
    MobileDockComponent,
    MobileSheetComponent,
    ProductBadgesComponent,
    CostPendingTagComponent,
    ProductImageCarouselComponent,
    ProductPricingComponent,
    PriceItemsTableComponent,
    ProductComponentsTableComponent,
    ProductDetailProductionComponent,
    ProductDetailEstampadoComponent,
    ProductDetailVariantsComponent,
    TiendanubeTagComponent,
    TiendanubeErrorNoticeComponent,
  ],
  templateUrl: './product-detail.component.html',
  styleUrl: './product-detail.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productsService = inject(ProductsService);
  private readonly catalogService = inject(ProductCatalogService);
  private readonly catalogSync = inject(RealtimeCatalogSyncService);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly formDialogs = inject(FormDialogService);
  private readonly mediaUpload = inject(MediaUploadService);
  private readonly settingsService = inject(SettingsService);
  private readonly costCalculation = inject(ProductCostCalculationService);
  private readonly ngrxStore = inject(Store);
  private readonly suppliesSignal = this.ngrxStore.selectSignal(selectSupplies);
  private readonly impresosSignal = this.ngrxStore.selectSignal(selectImpresos);
  private readonly suppliesFacade = inject(SuppliesFacade);
  private readonly impresosService = inject(ImpresosService);
  private readonly saleCart = inject(SaleCartService);
  private readonly characteristicsService = inject(CharacteristicsService);
  characteristicCatalog: Characteristic[] = [];
  readonly tiendanube = inject(TiendanubePublicationService);
  /** Solo admin borra productos (§22). */
  readonly adminAccess = toSignal(inject(UserAccessService).adminAccess$, {
    initialValue: false,
  });
  product: Product | null = null;
  colorCatalog: ColorConfig[] = [];
  generalSettings: GeneralSettings | null = null;
  profitMargins: ServiceProfitMargins = { ...DEFAULT_PROFIT_MARGINS };
  wholesaleDiscount: WholesaleDiscountSettings = {
    ...DEFAULT_WHOLESALE_DISCOUNT,
  };
  attachments: ProductAttachment[] = [];
  categories: Category[] = [];
  catalogProducts: Product[] = [];
  stock: ProductStockOverview | null = null;
  loading = true;
  notFound = false;

  publishLoading = false;
  attachmentsSaving = false;
  /** Cambio de adjuntos que llegó mientras se guardaba el anterior. */
  private queuedAttachments: ProductAttachment[] | null = null;
  attachmentsError = '';
  mobileActionsOpen = false;
  cartNotice = '';

  readonly uploadProductAttachment: DbAttachmentUploadFn = (file) =>
    firstValueFrom(this.mediaUpload.uploadProductAttachment(file));

  get product3d(): Product3D | null {
    return this.product && isProduct3D(this.product) ? this.product : null;
  }

  get productEstampado(): ProductEstampado | null {
    return this.product?.type === ProductType.ESTAMPADO
      ? (this.product as ProductEstampado)
      : null;
  }

  get stockOverview(): ProductStockOverview {
    return productStockOverview(this.product ?? { stock: 0 }, this.stock);
  }

  ngOnInit(): void {
    this.suppliesFacade.load(false);
    this.tiendanube.load();
    this.characteristicsService
      .watch()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => {
        this.characteristicCatalog = items;
        this.cdr.markForCheck();
      });
    this.characteristicsService
      .refresh()
      .subscribe({ error: () => undefined });
    this.impresosService
      .getImpresos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cdr.markForCheck());
    this.settingsService
      .getGeneralSettings()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (settings) => {
          this.generalSettings = settings;
          this.colorCatalog = settings.colors ?? [];
          this.profitMargins = normalizeProfitMargins(settings.profitMargins);
          this.wholesaleDiscount = normalizeWholesaleDiscount(
            settings.wholesaleDiscount,
          );
          this.cdr.markForCheck();
        },
      });

    this.route.paramMap
      .pipe(
        map((params) => params.get('id')),
        switchMap((id) => this.loadProduct(id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        if (!result) return;
        this.product = result.product;
        this.attachments = normalizeProductAttachments(
          result.product.attachments,
        );
        this.categories = result.categories;
        this.catalogProducts = result.catalog;
        this.stock = result.stock;
        this.loading = false;
        this.cdr.markForCheck();
      });

    this.realtime.bindSmartReload(
      this.destroyRef,
      'products',
      (event) => this.handleRealtime(event),
      {
        skip: () => this.publishLoading || this.attachmentsSaving,
      },
    );
  }

  get categoryNames(): string[] {
    if (!this.product) return [];
    return resolveCategoryNames(this.product.categoryIds, this.categories);
  }

  get resolvedComponents() {
    return normalizeProductComponents(
      this.product?.components ?? [],
      this.catalogProducts,
    );
  }

  get hasComponents(): boolean {
    return this.resolvedComponents.length > 0;
  }

  get displayCost(): number {
    return this.product?.cost ?? 0;
  }

  /** Precio de lista guardado (antes del descuento del producto). */
  get listPrice(): number {
    return this.product?.price ?? 0;
  }

  /** Precio de venta: lista − descuento propio. Base del mayorista y del margen. */
  get displayPrice(): number {
    return this.product ? productSalePrice(this.product) : 0;
  }

  get hasVariants(): boolean {
    return hasVariants(this.product);
  }

  /** Menor precio de venta si hay precios distintos por opción (§31). */
  get fromPrice(): number | null {
    const product = this.product;
    if (!product || !hasPriceRange(product)) return null;
    return productSalePrice({ ...product, price: variantMinPrice(product) });
  }

  get hasDiscount(): boolean {
    return this.product ? hasProductDiscount(this.product) : false;
  }

  get discountTag(): string {
    return this.product
      ? productDiscountLabel(this.product, formatCurrencyArs)
      : '';
  }

  get displayProfit(): number {
    if (!this.product) return 0;
    if (this.hasDiscount) return this.displayPrice - this.displayCost;
    return this.product.profit ?? this.displayPrice - this.displayCost;
  }

  /** Margen objetivo del área del producto (impresión 3D / estampado). */
  get targetMarginPercent(): number {
    if (!this.product) return 0;
    return getMarginForProductType(this.product.type, this.profitMargins);
  }

  get isPublished(): boolean {
    return this.product ? isProductPublished(this.product) : false;
  }

  get publishActionLabel(): string {
    return this.isPublished ? 'Despublicar' : 'Publicar';
  }

  get grams(): number {
    if (!this.product3d) return 0;
    return resolveProductGrams(this.product3d, this.catalogProducts);
  }

  readonly formatDuration = formatDuration;

  get printHours(): number {
    if (!this.product3d) return 0;
    return resolveProductPrintTimeHours(this.product3d, this.catalogProducts);
  }

  get workHours(): number {
    if (!this.product3d) return 0;
    return resolveProductWorkTimeHours(this.product3d, this.catalogProducts);
  }

  get wholesalePrice(): number | null {
    const percent = this.wholesaleDiscount.percent;
    if (!(percent > 0) || !(this.displayPrice > 0)) return null;
    // Igual que el backend: solo si el mayorista está activo para el área del producto.
    const area = this.product ? resolveProfitArea(this.product) : null;
    if (
      !this.wholesaleDiscount.enabled ||
      !area ||
      !this.wholesaleDiscount.serviceTypes.includes(area)
    ) {
      return null;
    }
    return wholesalePriceFromList(this.displayPrice, percent, this.displayCost);
  }

  /** True si el piso (costo + 10 %) subió el precio mayorista. */
  get wholesaleFloorApplied(): boolean {
    if (this.wholesalePrice == null) return false;
    return wholesaleFloorApplied(
      this.displayPrice,
      this.wholesaleDiscount.percent,
      this.displayCost,
    );
  }

  readonly wholesaleFloorNote = WHOLESALE_FLOOR_NOTE;

  get mobileMetaLine(): string {
    if (!this.product) return '';
    const parts: string[] = [];
    if (this.categoryNames.length) {
      parts.push(this.categoryNames.join(', '));
    }
    if (this.product.size?.trim()) {
      parts.push(this.product.size.trim());
    }
    const updated = formatUpdatedRelative(this.product.updatedAt);
    if (updated) parts.push(updated);
    return parts.join(' · ');
  }

  get mobileMarginLine(): string {
    const margin = this.marginPercent;
    const total = this.totalMarginPercent;
    const target = this.targetMarginPercent;
    const nbsp = '\u00a0';
    const marginPart =
      margin == null ? 'Sin margen' : `Margen del proceso ${margin}${nbsp}%`;
    const totalPart = total == null ? '' : ` · total ${total}${nbsp}%`;
    return `${marginPart} · objetivo ${target}${nbsp}%${totalPart}`;
  }

  /** Mano de obra del producto (armado si es compuesto): no lleva margen. */
  get laborCost(): number {
    return resolveProductLaborCost(
      this.product,
      this.catalogProducts,
      this.generalSettings?.laborCostPerHour,
    );
  }

  /** Margen sobre el costo sin mano de obra (null si no hay base). */
  get marginPercent(): number | null {
    return productProcessMarginRounded(
      this.product ?? { cost: 0 },
      this.displayPrice,
      this.laborCost,
    );
  }

  /** Margen total: sobre el costo total, con todo adentro (§16.1.1). */
  get totalMarginPercent(): number | null {
    return totalMarginPercentRounded(this.displayPrice, this.displayCost);
  }

  /** Avisos de precio por debajo del costo (lista y mayorista). */
  get priceWarnings(): string[] {
    const cost = this.displayCost;
    const price = this.displayPrice;
    const warnings: string[] = [];
    if (!(cost > 0) || !(price > 0)) return warnings;
    const nbsp = '\u00a0';
    if (price < cost) {
      warnings.push(
        `Precio de lista por debajo del costo (${formatCurrencyArs(price)} < ${formatCurrencyArs(cost)}). Se vende a pérdida.`,
      );
    }
    const wholesale = this.wholesalePrice;
    if (wholesale != null && wholesale < cost) {
      warnings.push(
        `Precio mayorista por debajo del costo (${formatCurrencyArs(wholesale)} < ${formatCurrencyArs(cost)}). Vender por mayor genera pérdida.`,
      );
    }
    return warnings;
  }

  private readonly supplyUnitPrice = (supplyId: string): number =>
    Number(this.suppliesSignal().find((item) => item.id === supplyId)?.unitPrice) ||
    0;

  /**
   * «Composición del costo» (§16.6): la misma tabla Ítem | Costo | % | Total de
   * la caja de precio del formulario, en solo lectura. La suma de costos es el
   * costo del producto y la de totales, el precio calculado de lista.
   */
  get priceTable(): PriceRowsResult | null {
    const product = this.product;
    const settings = this.generalSettings;
    // Sin costo cargado la composición mostraría toda la venta como ganancia.
    if (!product || !settings || product.costPending) return null;
    const unitPriceOf = this.supplyUnitPrice;
    const errorPercent = Number(settings.errorMarginPercent) || 0;
    const supplyLines = normalizeEstampadoSupplies(
      (product as { supplies?: EstampadoSupplyLine[] }).supplies,
    );
    const packagingLines = normalizeEstampadoSupplies(
      product.packagingSupplies,
    );
    const catalog = this.suppliesSignal();
    const labor = this.hasComponents
      ? this.laborCost
      : Math.min(this.laborCost, Math.max(0, this.displayCost));
    const packagingValue = Math.round(
      productPackagingValue(product, this.catalogProducts, unitPriceOf),
    );
    const packagingExtra = Math.max(
      0,
      packagingValue - supplyLinesValue(packagingLines, unitPriceOf),
    );

    let pieces: PriceRowPiece[] = [];
    let process: PriceRowsInput['process'] = null;
    if (this.hasComponents) {
      pieces = this.resolvedComponents.map((item, index) => {
        const part = this.catalogProducts.find((p) => p.id === item.productId);
        return {
          index,
          name: part?.name ?? 'Pieza',
          quantity: Math.max(1, Number(item.quantity) || 1),
          // El packaging de la pieza va aparte (§27.4).
          unitCost: part
            ? pieceCostWithoutPackaging(
                part,
                Number(part.cost) || 0,
                this.catalogProducts,
                unitPriceOf,
              )
            : 0,
          listUnitPrice: getComponentLinePrice(
            this.catalogProducts,
            item.productId,
            1,
            unitPriceOf,
          ),
          marginPercent: item.marginPercent,
        };
      });
    } else {
      const cost = Math.max(
        0,
        Math.round(this.displayCost) -
          supplyLinesCost(supplyLines, unitPriceOf, errorPercent) -
          packagingValue -
          labor,
      );
      // El error del proceso va sin el margen del área (§16.1.1, 2026-12-11).
      const processError = Math.round(
        Number(this.processCostBreakdown(settings)?.errorMarginCost) || 0,
      );
      process = {
        cost,
        errorCost: Math.min(processError, cost),
        areaMarginPercent: this.targetMarginPercent,
        adjustPercent: product.processMarginPercent,
        children: this.processBreakdownRows(settings),
      };
    }

    return buildPriceRows({
      supplyLines,
      packagingLines,
      packagingExtraValue: packagingExtra,
      unitPriceOf,
      supplyName: (line, kind) => {
        const found = catalog.find((item) => item.id === line.supplyId);
        return found
          ? supplyLineName(
              line,
              found,
              kind === 'supply' ? this.characteristicCatalog : undefined,
            )
          : 'Insumo';
      },
      errorMarginPercent: errorPercent,
      pieces,
      process,
      laborCost: labor,
      laborName: this.hasComponents ? 'Armado (mano de obra)' : 'Mano de obra',
    });
  }

  /**
   * La tabla muestra el precio calculado (suma de totales). Si el precio
   * guardado difiere (precio fijo o guardado antes de §16.6), se explica en
   * filas aparte con el calculado y el guardado.
   */
  get priceTableShowsFixed(): boolean {
    const table = this.priceTable;
    if (!this.product || !table) return false;
    return Math.round(table.total) !== Math.round(this.listPrice);
  }

  /** Es fijo solo si se guardó marcado como «Precio fijo» (suggestedPrice > 0). */
  get isFixedPrice(): boolean {
    return isFixedPriceProduct(this.product);
  }

  /** Rótulo del precio guardado cuando difiere del calculado. */
  get storedPriceLabel(): string {
    return this.isFixedPrice ? 'Precio fijo' : 'Precio guardado (desactualizado)';
  }

  /** Desglose del proceso: material, purga, luz, máquina y error del proceso. */
  private processBreakdownRows(settings: GeneralSettings): PriceRowChild[] {
    const breakdown = this.processCostBreakdown(settings);
    if (!breakdown) return [];
    const estampado = this.product?.type === ProductType.ESTAMPADO;
    return [
      { label: estampado ? 'Impresos' : 'Material', cost: breakdown.materialCost },
      { label: 'Purga AMS', cost: breakdown.purgeCost ?? 0 },
      { label: estampado ? 'Luz (plancha)' : 'Luz', cost: breakdown.energyCost },
      { label: estampado ? 'Plancha' : 'Máquina', cost: breakdown.machineCost },
      { label: 'Margen de error', cost: breakdown.errorMarginCost },
    ]
      .map((row) => ({ ...row, cost: Math.round(Number(row.cost) || 0) }))
      .filter((row) => row.cost > 0);
  }

  private processCostBreakdown(settings: GeneralSettings): CostBreakdown | null {
    if (this.product3d) return this.printedCostBreakdown(this.product3d, settings);
    const estampado = this.productEstampado;
    if (!estampado) return null;
    return this.costCalculation.calculateCost(
      {
        type: ProductType.ESTAMPADO,
        workTimeHours: Number(estampado.workTimeHours) || 0,
        estampadoPrints: estampado.prints,
        estampadoPressCycles: estampado.pressCycles,
      },
      { settings, impresos: this.impresosSignal() },
    );
  }

  /** % del resumen: el margen del proceso; la ganancia real va en $ (2026-12-13). */
  get priceTableProfitPercent(): number | null {
    return this.marginPercent;
  }

  private printedCostBreakdown(
    printed: Product3D,
    settings: GeneralSettings,
  ): CostBreakdown {
    return this.costCalculation.calculateCost(
      {
        type: printed.type,
        grams: this.grams,
        purgeGrams: printed.purgeGrams,
        printTimeHours: this.printHours,
        workTimeHours: this.workHours,
        brand: printed.brand,
        filamentType: printed.filamentType,
        filaments: printed.filaments,
        resinType: printed.resinType,
        washMinutes: printed.washMinutes,
        cureMinutes: printed.cureMinutes,
      },
      { settings },
    );
  }

  ngOnDestroy(): void {
    this.closeMobileActions();
  }

  openMobileActions(): void {
    if (this.mobileActionsOpen) return;
    this.mobileActionsOpen = true;
    this.cdr.markForCheck();
  }

  closeMobileActions(): void {
    if (!this.mobileActionsOpen) return;
    this.mobileActionsOpen = false;
    this.cdr.markForCheck();
  }

  readonly mobileDockActions: MobileDockAction[] = [
    { id: 'sell', label: 'Vender', kind: 'primary' },
  ];

  onMobileDockAction(id: string): void {
    if (id === 'sell') {
      this.sellProduct();
    }
  }

  sellProduct(): void {
    const product = this.product;
    if (!product) return;
    if (!hasVariants(product)) {
      this.addToCart(product);
      return;
    }
    // Con características se elige antes de sumar (§31).
    this.formDialogs
      .openVariantChoose({
        product,
        allowWithoutStock: true,
        availableFor: (characteristics) =>
          saleLineStock({
            line: { productId: product.id, quantity: 0, characteristics },
            product,
            products: [product],
            overview: product.stockOverview,
            cart: this.saleCart.getLines(),
          }),
      })
      .subscribe((characteristics) => {
        if (characteristics) this.addToCart(product, characteristics);
      });
  }

  private addToCart(
    product: Product,
    characteristics?: LineCharacteristic[],
  ): void {
    const result = this.saleCart.addProduct(product, 1, characteristics);
    this.cartNotice = result.ok
      ? `${product.name} quedó en el carrito de ventas.`
      : (result.error ?? 'No se pudo agregar al carrito');
    this.cdr.markForCheck();
    if (result.ok) {
      void this.router.navigateByUrl('/ventas/nueva');
    }
  }

  openEdit(): void {
    if (!this.product) return;
    void this.router.navigate(['/productos', this.product.id, 'editar'], {
      state: { returnTo: `/productos/${this.product.id}` },
    });
  }

  duplicating = false;

  openDuplicate(): void {
    if (!this.product || this.duplicating) return;
    this.duplicating = true;
    this.cdr.markForCheck();
    this.productsService
      .duplicateProduct(this.product.id)
      .pipe(
        finalize(() => {
          this.duplicating = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (created) => {
          this.cartNotice = `Copia creada: ${created.name}`;
          this.cdr.markForCheck();
          void this.router.navigate(['/productos', created.id]);
        },
        error: (err) => {
          this.formDialogs
            .openConfirm({
              title: 'No se pudo duplicar',
              message: extractApiErrorMessage(
                err,
                'No se pudo duplicar el producto',
              ),
              confirmLabel: 'Entendido',
              alertOnly: true,
            })
            .subscribe();
        },
      });
  }

  deleteProduct(): void {
    if (!this.product) return;
    const product = this.product;
    this.formDialogs
      .openConfirm({
        title: 'Eliminar producto',
        message: `¿Eliminar "${product.name}"?`,
        confirmLabel: 'Eliminar',
        confirmVariant: 'delete',
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.productsService.deleteProduct(product.id).subscribe({
          next: () => {
            this.catalogService.loadProducts({ all: true, refresh: true });
            void this.router.navigate(['/productos']);
          },
          error: (err) => {
            this.formDialogs
              .openConfirm({
                title: 'No se pudo eliminar',
                message: extractApiErrorMessage(
                  err,
                  'No se pudo eliminar el producto',
                ),
                confirmLabel: 'Entendido',
                alertOnly: true,
              })
              .subscribe();
          },
        });
      });
  }

  tiendanubeLabel(item: TiendanubeActionItem): string {
    const busy = this.tiendanube.busy();
    return busy?.productId === this.product?.id && busy?.action === item.action
      ? busy.label || item.label
      : item.label;
  }

  runTiendanube(action: TiendanubeAction): void {
    const product = this.product;
    if (!product) return;
    this.cartNotice = '';
    void this.tiendanube.run(product, action).then((message) => {
      if (!message) return;
      this.cartNotice = message;
      this.cdr.markForCheck();
    });
  }

  togglePublished(): void {
    if (!this.product || this.publishLoading) return;

    const nextPublished = !this.isPublished;
    const action = nextPublished ? 'publicar' : 'despublicar';
    const previous = this.product;
    this.formDialogs
      .openConfirm({
        title: nextPublished ? 'Publicar producto' : 'Despublicar producto',
        message: `¿${action.charAt(0).toUpperCase()}${action.slice(1)} "${previous.name}" en el catálogo?`,
        confirmLabel: nextPublished ? 'Publicar' : 'Despublicar',
      })
      .subscribe((confirmed) => {
        if (confirmed) this.applyPublished(previous, nextPublished);
      });
  }

  private applyPublished(previous: Product, nextPublished: boolean): void {
    this.product = { ...previous, published: nextPublished };
    this.publishLoading = true;
    this.cdr.markForCheck();

    this.productsService
      .updateProduct(previous.id, { published: nextPublished })
      .subscribe({
        next: (updated) => {
          this.publishLoading = false;
          this.product = updated;
          this.catalogService.loadProducts({ all: true, refresh: true });
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.publishLoading = false;
          this.product = previous;
          this.cdr.markForCheck();
          this.formDialogs
            .openConfirm({
              title: 'No se pudo actualizar',
              message: extractApiErrorMessage(
                err,
                'No se pudo actualizar el producto',
              ),
              confirmLabel: 'Entendido',
              alertOnly: true,
            })
            .subscribe();
        },
      });
  }

  private handleRealtime(event: RealtimeEvent): void {
    this.catalogSync.handleEvent(event);
    this.reloadCurrentProduct();
  }

  private reloadCurrentProduct(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;

    this.loadProduct(id, true).subscribe((result) => {
      if (!result) return;
      this.product = result.product;
      this.attachments = normalizeProductAttachments(
        result.product.attachments,
      );
      this.categories = result.categories;
      this.catalogProducts = result.catalog;
      this.stock = result.stock;
      this.loading = false;
      this.cdr.markForCheck();
    });
  }

  onAttachmentsChange(next: ProductAttachment[]): void {
    if (!this.product) return;
    if (this.attachmentsSaving) {
      this.queuedAttachments = next;
      this.attachments = next;
      return;
    }

    const previous = this.product;
    const previousAttachments = this.attachments;
    this.attachments = next;
    this.attachmentsSaving = true;
    this.attachmentsError = '';
    this.product = { ...this.product, attachments: next };
    this.cdr.markForCheck();

    this.productsService
      .updateProduct(previous.id, { attachments: next })
      .subscribe({
        next: (updated) => {
          this.attachmentsSaving = false;
          this.product = updated;
          this.attachments = normalizeProductAttachments(updated.attachments);
          const queued = this.queuedAttachments;
          this.queuedAttachments = null;
          if (queued) this.onAttachmentsChange(queued);
          this.catalogService.loadProducts({ all: true, refresh: true });
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.attachmentsSaving = false;
          this.queuedAttachments = null;
          this.product = previous;
          this.attachments = previousAttachments;
          this.attachmentsError = extractApiErrorMessage(
            err,
            'No se pudieron guardar los archivos adjuntos',
          );
          this.cdr.markForCheck();
        },
      });
  }

  /**
   * `silent`: recarga por realtime. No muestra el skeleton (`loading`) para no
   * perder el scroll ni las secciones abiertas.
   */
  private loadProduct(id: string | null, silent = false) {
    if (!id) {
      this.notFound = true;
      this.loading = false;
      return of(null);
    }

    if (!silent) {
      this.loading = true;
      this.notFound = false;
      this.cdr.markForCheck();
    }

    // Primer pintado con solo el producto (GET /products/:id); el resto
    // (categorías, catálogo completo y stock) llega después con /overview.
    return this.productsService.getProduct(id).pipe(
      switchMap((product) => {
        const partial = {
          product,
          categories: this.categories,
          catalog: this.catalogProducts,
          stock: this.stock,
        };
        return this.productsService.getProductOverview(id).pipe(
          map(({ product: full, categories, catalogProducts, stock }) => ({
            product: full,
            categories,
            catalog: catalogProducts,
            stock,
          })),
          catchError(() => of(null)),
          switchMap((full) => (full ? of(full) : EMPTY)),
          startWith(partial),
        );
      }),
      catchError((err) => {
        this.loading = false;
        if (!silent || err.status === 404) {
          this.notFound = err.status === 404;
        }
        this.cdr.markForCheck();
        return of(null);
      }),
    );
  }
}

function formatUpdatedRelative(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 0) return 'actualizado recién';
  const days = Math.floor(diffMs / 86_400_000);
  if (days <= 0) return 'actualizado hoy';
  if (days === 1) return 'actualizado hace 1 día';
  if (days < 30) return `actualizado hace ${days} días`;
  const months = Math.floor(days / 30);
  if (months === 1) return 'actualizado hace 1 mes';
  return `actualizado hace ${months} meses`;
}
