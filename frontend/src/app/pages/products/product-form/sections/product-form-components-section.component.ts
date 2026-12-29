import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  inject, DestroyRef } from '@angular/core';
import { Subject, takeUntil } from 'rxjs';
import {
  Category,
  ColorConfig,
  GeneralSettings,
  INDISTINTO_COLOR_ID,
  Product,
  ProductComponent,
  ProductType,
} from '../../../../core/models';
import { ProductCostCalculationService } from '../../../../core/services/product-cost-calculation.service';
import { ProductsService } from '../../../../core/services/products.service';
import { CatalogFacade } from '../../../../store/catalog/catalog.facade';
import { SettingsFacade } from '../../../../store/settings/settings.facade';
import { ProductFormPricingFacade } from '../store/product-form-pricing/product-form-pricing.facade';
import {
  sumComponentsCost,
  sumComponentsPrice,
} from '../../../../shared/utils/product.helpers';
import { computeAssemblableUnits } from '../../../../shared/utils/stock.helpers';
import { hasVariants } from '../../../../shared/utils/product-variants.util';
import { CurrencyArsPipe } from '../../../../shared/pipes/labels.pipe';
import { ProductComponentsTableComponent } from '../../../../components/product-components-table/product-components-table.component';
import { ProductPiecePickerComponent } from '../../../../components/product-piece-picker/product-piece-picker.component';
import { ProductFormAssemblyComponent } from './product-form-assembly/product-form-assembly.component';

export interface ProductFormComponentsValue {
  components: ProductComponent[];
  assemblyTimeHours: number;
}

@Component({
  selector: 'app-product-form-components-section',
  standalone: true,
  imports: [
    CurrencyArsPipe,
    ProductComponentsTableComponent,
    ProductPiecePickerComponent,
    ProductFormAssemblyComponent,
  ],
  templateUrl: './product-form-components-section.component.html',
  styleUrl: './product-form-components-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFormComponentsSectionComponent implements OnInit, OnDestroy {
  private readonly catalogFacade = inject(CatalogFacade);
  private readonly productsService = inject(ProductsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly pricingStore = inject(ProductFormPricingFacade);
  private readonly productCost = inject(ProductCostCalculationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy$ = new Subject<void>();

  @Input() productType: ProductType = ProductType.FDM;
  @Input() editingProductId: string | null = null;
  /**
   * «Sumar el packaging de las piezas» (§27.4). Apagado, las piezas se
   * muestran y suman sin su packaging, igual que el cálculo del precio.
   */
  @Input() set sumPiecesPackaging(value: boolean) {
    const next = value === true;
    if (next === this._sumPiecesPackaging) return;
    this._sumPiecesPackaging = next;
    if (this.ready) this.syncPricingContributions();
    this.cdr.markForCheck();
  }
  private _sumPiecesPackaging = false;

  /** Con el tilde apagado, separa el packaging de cada pieza. */
  readonly pieceSupplyUnitPrice = (supplyId: string): number =>
    this.productCost.supplyUnitPrice(supplyId);

  get piecePriceResolver(): ((supplyId: string) => number) | undefined {
    return this._sumPiecesPackaging ? undefined : this.pieceSupplyUnitPrice;
  }
  @Output() readonly valueChange = new EventEmitter<ProductFormComponentsValue>();

  catalogProducts: Product[] = [];
  /** Piezas candidatas del servidor (sin ciclos, con costo vigente). */
  private candidates: Product[] | null = null;
  categories: Category[] = [];
  components: ProductComponent[] = [];
  colorCatalog: ColorConfig[] = [];
  assemblyTimeHours = 0;
  catalogLoading = true;
  /** UI del mock: refleja el comportamiento actual (siempre se descuentan piezas). */
  deductPiecesOnSale = true;
  laborCostPerHour = 0;

  private ready = false;
  private lastEmitted: ProductFormComponentsValue | null = null;

  @Input() set value(v: ProductFormComponentsValue | null) {
    if (!v) {
      return;
    }

    if (!this.isSameValue(v, this.currentValue())) {
      this.components = [...v.components];
      this.assemblyTimeHours = v.assemblyTimeHours;
    }

    this.lastEmitted = {
      components: [...v.components],
      assemblyTimeHours: v.assemblyTimeHours,
    };
    this.ready = true;
    this.cdr.markForCheck();
  }

  ngOnInit(): void {
    this.catalogFacade.loadAllProducts(true);
    this.catalogFacade.load(false);
    this.loadCandidates();
    this.catalogFacade.allProductsLoading$
      .pipe(takeUntil(this.destroy$))
      .subscribe((loading) => {
        this.catalogLoading = loading;
        this.cdr.markForCheck();
      });
    this.catalogFacade.allProductsLoaded$
      .pipe(takeUntil(this.destroy$))
      .subscribe((loaded) => {
        if (loaded) {
          this.catalogLoading = false;
          this.cdr.markForCheck();
        }
      });
    this.catalogFacade.allProducts$
      .pipe(takeUntil(this.destroy$))
      .subscribe((products) => {
        this.catalogProducts = products;
        this.syncPricingContributions();
        this.cdr.markForCheck();
      });
    this.catalogFacade.categories$
      .pipe(takeUntil(this.destroy$))
      .subscribe((categories) => {
        this.categories = categories;
        this.cdr.markForCheck();
      });

    this.settingsFacade
      .watchUntilDestroyed(this.destroyRef)
      .subscribe((settings: GeneralSettings | null) => {
        this.colorCatalog = settings?.colors ?? [];
        this.laborCostPerHour = Number(settings?.laborCostPerHour) || 0;
        this.cdr.markForCheck();
      });

    queueMicrotask(() => {
      if (!this.ready) {
        this.ready = true;
        this.cdr.markForCheck();
      }
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get isEstampado(): boolean {
    return this.productType === ProductType.ESTAMPADO;
  }

  /** Lo que ofrece el selector: candidatos del servidor o, mientras cargan, el catálogo. */
  get pickerProducts(): Product[] {
    return this.candidates ?? this.catalogProducts;
  }

  private loadCandidates(): void {
    this.productsService
      .getComponentCandidates(this.editingProductId ?? undefined)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (items) => {
          this.candidates = items;
          this.cdr.markForCheck();
        },
        error: () => {
          this.candidates = null;
        },
      });
  }

  get excludeIds(): string[] {
    const ids = this.components.map((component) => component.productId);
    // Un producto con características no puede ser pieza (§31).
    ids.push(
      ...this.pickerProducts.filter(hasVariants).map((product) => product.id),
    );
    if (this.editingProductId) ids.push(this.editingProductId);
    return ids;
  }

  get distinctCount(): number {
    return this.components.length;
  }

  get totalUnits(): number {
    return this.components.reduce(
      (sum, item) => sum + Math.max(1, Math.trunc(Number(item.quantity) || 1)),
      0,
    );
  }

  get partsCost(): number {
    return sumComponentsCost(
      this.catalogProducts,
      this.components,
      this.piecePriceResolver,
    );
  }

  get assemblableUnits(): number {
    return computeAssemblableUnits(
      {
        id: this.editingProductId || '__draft-product__',
        type: this.productType,
        includesPieces: true,
        components: this.components,
        stock: 0,
        finishedStock: 0,
      },
      this.catalogProducts,
    );
  }

  get assemblyHint(): string {
    const rate = new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
    }).format(this.laborCostPerHour || 0);
    return `Encastrar, revisar y empacar - ${rate}/h`;
  }

  addPiece(productId: string): void {
    if (!productId) return;
    if (this.components.some((component) => component.productId === productId)) {
      return;
    }

    this.components = [
      ...this.components,
      {
        productId,
        quantity: 1,
        colorId: INDISTINTO_COLOR_ID,
      },
    ];
    this.emitIfLoaded();
  }

  onPieceCreated(product: Product): void {
    if (!this.catalogProducts.some((item) => item.id === product.id)) {
      this.catalogProducts = [...this.catalogProducts, product];
    }
    if (this.candidates && !this.candidates.some((item) => item.id === product.id)) {
      this.candidates = [...this.candidates, product];
    }
    this.cdr.markForCheck();
  }

  updateComponentColor(productId: string, colorId: string): void {
    this.components = this.components.map((component) =>
      component.productId === productId
        ? { ...component, colorId }
        : component,
    );
    this.emitIfLoaded();
  }

  updateComponentQuantity(productId: string, quantity: number): void {
    const next = Math.max(1, Math.floor(Number(quantity) || 1));
    this.components = this.components.map((component) =>
      component.productId === productId
        ? { ...component, quantity: next }
        : component,
    );
    this.emitIfLoaded();
  }

  removeComponent(productId: string): void {
    this.components = this.components.filter(
      (component) => component.productId !== productId,
    );
    this.emitIfLoaded();
  }

  onFieldChange(): void {
    this.emitIfLoaded();
  }

  readValue(): ProductFormComponentsValue {
    return this.currentValue();
  }

  private currentValue(): ProductFormComponentsValue {
    return {
      components: [...this.components],
      assemblyTimeHours: this.assemblyTimeHours,
    };
  }

  private emitIfLoaded(): void {
    if (!this.ready) {
      return;
    }

    const next = this.currentValue();
    if (this.isSameValue(next, this.lastEmitted)) {
      return;
    }

    this.lastEmitted = next;
    this.syncPricingContributions();
    this.valueChange.emit(next);
    this.cdr.markForCheck();
  }

  private syncPricingContributions(): void {
    const partsCost = sumComponentsCost(
      this.catalogProducts,
      this.components,
      this.piecePriceResolver,
    );
    const partsPrice = sumComponentsPrice(
      this.catalogProducts,
      this.components,
      this.piecePriceResolver,
    );
    this.pricingStore.setCostContribution('components', partsCost);
    this.pricingStore.setComponentsPrice(partsPrice);
  }

  private isSameValue(
    a: ProductFormComponentsValue,
    b: ProductFormComponentsValue | null,
  ): boolean {
    if (!b) {
      return false;
    }

    if (a.assemblyTimeHours !== b.assemblyTimeHours) {
      return false;
    }

    if (a.components.length !== b.components.length) {
      return false;
    }

    return a.components.every(
      (component, index) =>
        component.productId === b.components[index]?.productId &&
        component.quantity === b.components[index]?.quantity &&
        (component.colorId ?? INDISTINTO_COLOR_ID) ===
          (b.components[index]?.colorId ?? INDISTINTO_COLOR_ID) &&
        (component.marginPercent ?? null) ===
          (b.components[index]?.marginPercent ?? null),
    );
  }
}
