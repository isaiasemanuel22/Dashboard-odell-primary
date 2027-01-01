import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
  ChangeDetectorRef,
  ElementRef,
  inject,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { Subject, takeUntil } from 'rxjs';
import {
  CreateProductPayload,
  MachineProfileRole,
  Product,
  ProductAttachment,
  ProductType,
  Supply,
  UpdateProductPayload,
} from '../../../core/models';
import {
  DbFormComponent,
  DbFormErrorComponent,
  FileUploadSession,
} from '@dashboard-form';
import type { DbSelectOption } from '@dashboard-form';
import { DbButtonComponent } from '../../../components/db-button/db-button.component';
import { createProductAttachmentId } from '../../../shared/utils/product-attachment.helpers';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { PRODUCT_TYPE_LABELS } from '../../../shared/constants/labels';
import { computeAssemblableUnits } from '../../../shared/utils/stock.helpers';
import { getMachineProfilesForProductType } from '../../../shared/utils/machine-profile.util';
import { SettingsFacade } from '../../../store/settings/settings.facade';
import { ProductFormFacade } from './product-form.facade';
import { ProductFormMissingSummaryComponent } from './product-form-missing-summary.component';
import { pickMissingControl, scrollToField } from '../../../shared/utils/form-missing.util';
import { ProductFormPricingService } from './product-form-pricing.service';
import { ProductFormPricingFacade } from './store/product-form-pricing/product-form-pricing.facade';
import { formatCurrencyArs } from '../../../shared/utils/currency-ars.util';
import { totalMarginPercentRounded } from '../../../shared/utils/product-margin.util';
import { productSalePrice } from '../../../shared/utils/product-discount.util';
import { ProductFormBasicFieldsComponent, ProductFormBasicFieldsValue } from './sections/product-form-basic-fields.component';
import { ProductFormProductionFieldsComponent } from './sections/product-form-production-fields.component';
import { ProductFormComponentsSectionComponent, ProductFormComponentsValue } from './sections/product-form-components-section.component';
import { ProductFormCategoriesSectionComponent } from './sections/product-form-categories-section.component';
import { ProductFormMediaSectionComponent } from './sections/product-form-media-section.component';
import { ProductFormCharacteristicsComponent } from './sections/product-form-characteristics/product-form-characteristics.component';
import { COLOR_CHARACTERISTIC_ID } from '../../../shared/utils/product-variants.util';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { ProductFormPricingSectionComponent } from './sections/product-form-pricing-section.component';
import {
  ProductForm3mfImportComponent,
  ProductForm3mfApplyPayload,
  ProductForm3mfPiecesPayload,
} from './sections/product-form-3mf-import/product-form-3mf-import.component';
import {
  apply3mfResultToProductForm,
  keepsLoadedGrams,
  buildComboPresetFromPieces,
} from './product-form-3mf-apply';
import {
  GCODE_READ_ONLY_HINT,
  isGcodeFileName,
} from '../../../shared/utils/gcode-file.util';
import { ProductFormRefreshComponent } from './sections/product-form-refresh/product-form-refresh.component';
import { ProductFormPreset } from './product-form.view-model';
import {
  draftSupplyNames,
  productDraftBase,
  productDraftChanges,
  type ProductDraft,
  type ProductDraftBase,
  type ProductDraftPrice,
} from './product-form-draft';

const FIELDS = 'app-product-form-production-fields';

type AccordionKey = 'datos' | 'piezas' | 'produccion' | 'media' | 'precio';

@Component({
  selector: 'app-product-form',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    DbFormComponent,
    DbFormErrorComponent,
    DbButtonComponent,
    ProductFormBasicFieldsComponent,
    ProductFormProductionFieldsComponent,
    ProductFormComponentsSectionComponent,
    ProductFormCategoriesSectionComponent,
    ProductFormMediaSectionComponent,
    ProductFormPricingSectionComponent,
    ProductForm3mfImportComponent,
    ProductFormMissingSummaryComponent,
    ProductFormCharacteristicsComponent,
    ProductFormRefreshComponent,
  ],
  providers: [ProductFormFacade, ProductFormPricingService],
  templateUrl: './product-form.component.html',
  styleUrls: [
    './product-form.component.scss',
    './product-form.mobile.scss',
    './product-form.page.scss',
  ],
})
export class ProductFormComponent implements OnInit, OnChanges, OnDestroy {
  readonly facade = inject(ProductFormFacade);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly breakpoint = inject(BreakpointService);
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly formDialogs = inject(FormDialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly destroy$ = new Subject<void>();

  private readonly pricingService = inject(ProductFormPricingService);
  private readonly pricingStore = inject(ProductFormPricingFacade);
  private readonly pricingVm = toSignal(this.pricingStore.vm$, {
    initialValue: null,
  });

  readonly isMobile = this.breakpoint.isMobile;
  preferredPrinterOptions: DbSelectOption[] = [
    { value: '', label: 'Cualquiera (la que termine antes)' },
  ];
  /** Campos aún marcados como venidos del .3mf (hasta que el usuario los edite). */
  sourcedFrom3mf = {
    filaments: false,
    printHours: false,
    purge: false,
  };
  /** .3mf leído en esta sesión (aún no necesariamente persistido). */
  private session3mfFile: File | null = null;
  private session3mfStored = false;
  /** Último .3mf ya subido (elegir otra placa del mismo archivo no lo repite). */
  private attached3mfFile: File | null = null;
  private applying3mf = false;
  /** Adjunto que corresponde al archivo leído en esta sesión, si está guardado. */
  session3mfAttachmentId: string | null = null;
  /** Adjunto que muestra la tarjeta cuando hay varios .3mf. */
  private card3mfId: string | null = null;
  /** Subida en curso del último .3mf elegido; las anteriores se descartan. */
  upload3mfPending: Promise<boolean> | null = null;
  upload3mfError = '';
  private upload3mfTurn = 0;
  private read3mfCount = 0;

  @ViewChild(ProductForm3mfImportComponent)
  private import3mf?: ProductForm3mfImportComponent;

  @Input() product: Product | null = null;
  /** `page`: la pantalla propia, con la columna de precio pegada al borde. */
  @Input() layout: 'dialog' | 'page' = 'dialog';
  /** Valores iniciales al crear (combo armado desde un .3mf con varias placas). */
  @Input() preset: ProductFormPreset | null = null;
  /** Borrador a recuperar; se aplica una sola vez, al abrir. */
  @Input() draft: ProductDraft | null = null;
  @Input() loading = false;
  @Input() error = '';
  /** En mobile el pie vive en `db-mobile-form-shell` / dock. */
  @Input() hideFooter = false;
  clientError = '';
  /** Marca en rojo los campos faltantes (tras tocar el resumen o intentar guardar). */
  showMissingErrors = false;
  @Output() save = new EventEmitter<CreateProductPayload | UpdateProductPayload>();
  @Output() cancel = new EventEmitter<void>();
  /** «Generar todas las placas» terminó: el diálogo reemplaza este form por el del combo. */
  @Output() comboRequested = new EventEmitter<ProductFormPreset>();

  @ViewChild('mediaSection')
  private mediaSection?: ProductFormMediaSectionComponent;

  @ViewChild(ProductFormBasicFieldsComponent)
  private basicFieldsSection?: ProductFormBasicFieldsComponent;

  @ViewChild(ProductFormComponentsSectionComponent)
  private componentsSection?: ProductFormComponentsSectionComponent;

  @ViewChild(ProductFormCategoriesSectionComponent)
  private categoriesSection?: ProductFormCategoriesSectionComponent;

  basicFields: ProductFormBasicFieldsValue | null = null;
  categoryIds: string[] | null = null;
  componentsValue: ProductFormComponentsValue | null = null;

  accDatos = true;
  accPiezas = false;
  accProduccion = false;
  accMedia = false;
  accPrecio = true;

  /** True tras interacción del usuario; ignora la carga inicial del producto. */
  private userEdited = false;

  /** True si el usuario tocó el form y se perderían cambios al cerrar. */
  hasUnsavedChanges(): boolean {
    // Las características se comparan contra lo cargado: solo las cambia el usuario.
    if (this.variantSnapshot() !== this.variantBaseline) return true;
    if (this.mediaSection?.hasEditedPhotos) return true;
    if (this.mediaSection?.hasUnsavedPhotoEdit) return true;
    if (!this.userEdited) return false;
    // Un click sin cambio real (o la carga inicial) no cuenta como modificación.
    return this.snapshot() !== this.baseline;
  }

  private baseline = '';
  private variantBaseline = '';
  private draftBase: ProductDraftBase | null = null;
  private draftBasePrice = '';

  /** Lo cargado hasta ahora, o null si no hay nada que se pueda perder. */
  draftData(supplies: readonly Supply[]): ProductDraft | null {
    if (!this.draftBase || !this.hasUnsavedChanges()) return null;
    const changes = productDraftChanges(this.facade.form, this.draftBase);
    const price: ProductDraftPrice = this.pricingService.draftPrice;
    const priceChanged = this.priceModeKey() !== this.draftBasePrice;
    if (!Object.keys(changes).length && !priceChanged) return null;
    return {
      changes,
      ...(priceChanged || 'suggestedPrice' in changes ? { price } : {}),
      productUpdatedAt: this.product?.updatedAt,
      supplyNames: draftSupplyNames(changes, supplies),
      pendingPhotos: !!this.mediaSection?.hasPendingPhotos,
    };
  }

  private priceModeKey(): string {
    const { fixed, calculated } = this.pricingService.draftPrice;
    return `${fixed}|${calculated}`;
  }

  /** Punto de comparación: lo cargado antes de que el usuario toque nada. */
  private resetBaselines(): void {
    this.baseline = this.snapshot();
    this.variantBaseline = this.variantSnapshot();
    this.draftBase = productDraftBase(this.facade.form);
    this.draftBasePrice = this.priceModeKey();
  }

  private variantSnapshot(): string {
    const { characteristics, variantStock, variantPrices } =
      this.facade.form.controls;
    return JSON.stringify([
      characteristics.value,
      variantStock.value,
      variantPrices.value,
    ]);
  }

  private snapshot(): string {
    const {
      categoryPicker,
      componentPicker,
      componentQty,
      characteristics,
      variantStock,
      variantPrices,
      ...rest
    } = this.facade.form.getRawValue();
    void characteristics;
    void variantStock;
    void variantPrices;
    void categoryPicker;
    void componentPicker;
    void componentQty;
    // `marginPercent: null` (lo que emiten las listas) es igual a no tenerlo.
    return JSON.stringify([rest, this.facade.usesCalculatedPrice], (key, value) =>
      key === 'marginPercent' && value == null ? undefined : value,
    );
  }

  private captureBaseline(): void {
    if (this.userEdited) return;
    this.baseline = this.snapshot();
    const { characteristics, variantStock, variantPrices } =
      this.draftBase ?? productDraftBase(this.facade.form);
    // Igual que `variantBaseline`: las características no se vuelven a tomar.
    this.draftBase = {
      ...productDraftBase(this.facade.form),
      characteristics,
      variantStock,
      variantPrices,
    };
    this.draftBasePrice = this.priceModeKey();
  }

  @HostListener('input')
  @HostListener('change')
  onFormFieldEdit(): void {
    this.userEdited = true;
  }

  @HostListener('click', ['$event'])
  onFormClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('[data-discard-safe]')) return;
    if (
      target.closest(
        'button, [role="button"], input, select, textarea, .type-switch__item, .pf-m-acc__h',
      )
    ) {
      this.userEdited = true;
    }
  }

  get productType(): ProductType {
    return this.basicFields?.type ?? this.facade.type;
  }

  /**
   * Precio de venta y margen para la barra fija mobile («Guardar cambios · $ X»).
   * Mismo precio que muestra el panel de precio (manual o conservado si aplica).
   */
  get dockPriceSummary(): { price: number; label: string; margin: number | null } | null {
    const vm = this.pricingVm();
    if (!vm || !(vm.price > 0)) return null;
    const manual = Number(this.pricingService.manualUnitPrice) || 0;
    let price = vm.price;
    if (manual > 0) {
      price = manual;
    } else {
      const held = this.pricingService.heldCatalogPrice();
      const next = Math.round(Number(this.pricingService.computedPrice) || vm.price);
      if (held != null && next > 0 && next !== held) price = held;
    }
    price = productSalePrice({
      price,
      discountPercent: this.facade.form.controls.discountPercent.value,
      discountAmount: this.facade.form.controls.discountAmount.value,
    });
    const margin = totalMarginPercentRounded(price, vm.totalCost);
    return { price, label: formatCurrencyArs(Math.round(price)), margin };
  }

  get missingFields(): string[] {
    const missing: string[] = [];
    if (!this.facade.form.controls.name.value.trim()) missing.push('nombre');
    if (this.currentCategoryIds().length < 1) missing.push('categoría');
    missing.push(...this.facade.missingRequiredFields);
    if (this.facade.is3D && this.facade.showProductionFields) {
      if (!(Number(this.facade.form.controls.printTimeHours.value) > 0)) {
        missing.push('horas de impresión');
      }
    }
    return missing;
  }

  /** Traído de la tienda (§29.6): ni el stock se guarda hasta completarlo. */
  get missingNote(): string {
    return this.product?.costPending
      ? 'Para guardar cambios, incluido el stock, hay que completar el producto.'
      : '';
  }

  /** Hay obligatorios sin completar: el botón de guardar queda deshabilitado. */
  get canSave(): boolean {
    return this.missingFields.length === 0;
  }

  /** Lleva a un faltante (abre el bloque cerrado), lo marca y lo enfoca. */
  goToMissing(label: string): void {
    this.showMissingErrors = true;
    const target = this.missingTarget(label);
    if (target.acc) this.openAccordion(target.acc);
    if (target.blockTitle) this.openCostBlocks([target.blockTitle]);
    this.cdr.markForCheck();
    setTimeout(() => {
      const root = this.host.nativeElement;
      let el: HTMLElement | null = null;
      if (target.blockTitle) el = this.findCostBlock(target.blockTitle);
      if (!el && target.selector) el = root.querySelector<HTMLElement>(target.selector);
      if (!el) return;
      const field = target.field ? pickMissingControl(el, target.field, target.label) : null;
      scrollToField(root, field ?? el, {
        highlight: !!target.blockTitle,
        highlightEl: el,
      });
    }, 60);
  }

  private missingTarget(label: string): {
    acc: AccordionKey;
    selector?: string;
    blockTitle?: string;
    /** Selectores del control exacto dentro del bloque. */
    field?: string;
    /** Etiqueta del campo (vista de tarjetas en mobile). */
    label?: string;
  } {
    switch (label) {
      case 'nombre':
        return { acc: 'datos', selector: '[data-missing="name"]' };
      case 'categoría':
        return { acc: 'datos', selector: '[data-missing="category"]' };
      case 'al menos una pieza':
        return { acc: 'piezas', selector: 'app-product-form-components-section' };
      case 'gramos':
        return { acc: 'produccion', blockTitle: 'Filamentos', field: 'input[aria-label="Gramos"]', label: 'Gramos', selector: FIELDS };
      case 'tipo de material':
        return { acc: 'produccion', blockTitle: 'Filamentos', field: 'select', selector: FIELDS };
      case 'mililitros de resina':
        return { acc: 'produccion', blockTitle: 'Resina', field: 'input[name^="resin-ml-"]', selector: FIELDS };
      case 'tipo de resina':
        return { acc: 'produccion', blockTitle: 'Resina', field: 'select', selector: FIELDS };
      case 'horas de impresión':
        return { acc: 'produccion', blockTitle: 'Impresión', field: 'input[name^="print-hours-"]', selector: FIELDS };
      case 'medida del impreso':
        return { acc: 'produccion', blockTitle: 'Impresos', field: '.line-table__measure input, .dynamic-list-dimensions input', selector: FIELDS };
      case 'insumo':
        return { acc: 'produccion', blockTitle: 'Insumos', field: 'select', selector: FIELDS };
      case 'precio en «Otros precios»':
        return { acc: 'precio', selector: 'app-product-form-variant-prices' };
      case 'precio fijo':
        return { acc: 'precio', selector: '.unit-price__control' };
      default:
        return label.startsWith('opciones de ')
          ? { acc: 'datos', selector: 'app-product-form-characteristics' }
          : { acc: 'datos' };
    }
  }

  private openAccordion(key: AccordionKey): void {
    switch (key) {
      case 'datos':
        this.accDatos = true;
        break;
      case 'piezas':
        this.accPiezas = true;
        break;
      case 'produccion':
        this.accProduccion = true;
        break;
      case 'media':
        this.accMedia = true;
        break;
      case 'precio':
        this.accPrecio = true;
        break;
    }
  }

  private findCostBlock(title: string): HTMLElement | null {
    const blocks = this.host.nativeElement.querySelectorAll<HTMLElement>(
      'details.cost-composition__block',
    );
    for (const block of Array.from(blocks)) {
      const t = block
        .querySelector('.cost-composition__summary-title')
        ?.textContent?.trim();
      if (t === title) return block;
    }
    return null;
  }

  /** Categorías que se ven en la sección (si ya existe) o las del formulario. */
  private currentCategoryIds(): string[] {
    return this.categoriesSection?.readValue() ?? this.facade.categoryIds;
  }

  get suggestedFinishedStock(): number {
    return computeAssemblableUnits(
      {
        id: this.product?.id || '__draft-product__',
        type: this.productType,
        includesPieces: true,
        components: this.facade.components,
        stock: 0,
        finishedStock: 0,
      },
      this.facade.catalogProducts,
    );
  }

  /** Abre los bloques de costo cerrados (Impresión, Mano de obra, Insumos). */
  private openCostBlocks(titles: string[]): void {
    if (titles.length) this.accProduccion = true;
    this.cdr.markForCheck();
    setTimeout(() => {
      const blocks = this.host.nativeElement.querySelectorAll<HTMLDetailsElement>(
        'details.cost-composition__block',
      );
      blocks.forEach((block) => {
        const title = block
          .querySelector('.cost-composition__summary-title')
          ?.textContent?.trim();
        if (title && titles.includes(title)) block.open = true;
      });
    }, 0);
  }

  private openBlocksForMissing(): void {
    const titles: string[] = [];
    for (const item of this.missingFields) {
      if (item === 'horas de impresión') titles.push('Impresión');
    }
    if (this.facade.missingRequiredFields.length) this.accProduccion = true;
    if (titles.length) this.openCostBlocks(titles);
  }

  ngOnInit(): void {
    this.facade.init(this.product);
    if (this.draft) {
      // Se compara contra el producto de hoy: lo recuperado sigue sin guardar.
      this.resetBaselines();
      this.userEdited = true;
      this.facade.applyDraft(this.draft);
    }
    if (!this.product) {
      this.openCostBlocks(['Impresión', 'Mano de obra', 'Insumos']);
    }
    this.syncBasicFields();
    this.syncCategoryIds();
    this.syncComponentsValue();
    this.settingsFacade
      .watchUntilDestroyed(this.destroyRef)
      .subscribe((settings) => {
        if (!settings) return;
        const printers = getMachineProfilesForProductType(
          settings,
          ProductType.FDM,
        ).filter(
          (p) => p.role === MachineProfileRole.PRINT && !!p.queueEnabled,
        );
        this.preferredPrinterOptions = [
          { value: '', label: 'Cualquiera (la que termine antes)' },
          ...printers.map((p) => ({ value: p.id, label: p.name })),
        ];
        this.cdr.markForCheck();
      });
    this.settingsFacade.ensureLoaded().subscribe();
    this.facade.form.controls.includesPieces.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.cdr.markForCheck());
    this.facade.form.controls.components.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.cdr.markForCheck());
    this.facade.form.controls.filamentLines.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (!this.applying3mf && this.sourcedFrom3mf.filaments) {
          this.sourcedFrom3mf = { ...this.sourcedFrom3mf, filaments: false };
        }
        this.cdr.markForCheck();
      });
    this.facade.form.controls.printTimeHours.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (!this.applying3mf && this.sourcedFrom3mf.printHours) {
          this.sourcedFrom3mf = { ...this.sourcedFrom3mf, printHours: false };
        }
        this.cdr.markForCheck();
      });
    this.facade.form.controls.purgeGrams.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (!this.applying3mf && this.sourcedFrom3mf.purge) {
          this.sourcedFrom3mf = { ...this.sourcedFrom3mf, purge: false };
        }
        this.cdr.markForCheck();
      });
    // Los adjuntos solo cambian por el usuario. Va antes que el form entero:
    // si no, quitar uno pasaría a ser el punto de comparación.
    this.facade.form.controls.attachments.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe((attachments) => {
        this.userEdited = true;
        this.forget3mfIfRemoved(attachments);
      });
    this.facade.form.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.captureBaseline();
        this.cdr.markForCheck();
      });
    if (!this.draft) this.resetBaselines();
    this.facade.characteristicsSync$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.cdr.markForCheck());
    this.facade.basicFieldsSync$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.syncBasicFields();
        this.cdr.markForCheck();
      });
    this.facade.categoryIdsSync$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.syncCategoryIds();
        this.cdr.markForCheck();
      });
    this.facade.componentsSync$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.syncComponentsValue();
        this.captureBaseline();
        this.cdr.markForCheck();
      });

    if (this.preset && !this.product) {
      this.applyPreset(this.preset);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['product'] && !changes['product'].firstChange) {
      const edited = this.userEdited;
      this.facade.setProduct(this.product);
      this.userEdited = edited;
      this.resetBaselines();
      this.syncBasicFields();
      this.syncCategoryIds();
      this.syncComponentsValue();
    }
  }

  get showCharacteristics(): boolean {
    return (
      this.productType !== ProductType.COMBO && !this.facade.includesPieces
    );
  }

  onVariantStockChange(): void {
    this.syncBasicFields();
    this.cdr.markForCheck();
  }

  onBasicFieldsChange(value: ProductFormBasicFieldsValue): void {
    const usesPieces =
      value.type === ProductType.COMBO || value.includesPieces;
    if (
      usesPieces &&
      this.facade.form.controls.characteristics.value.length > 0
    ) {
      this.confirmDropCharacteristics(value);
      return;
    }
    if (this.changesTo3dWithColor(value)) {
      this.confirmDropColor(value);
      return;
    }
    this.applyBasicFields(value);
  }

  private confirmDropCharacteristics(value: ProductFormBasicFieldsValue): void {
    this.formDialogs
      .openConfirm({
        title: 'Quitar características',
        message:
          'Un combo o un producto con piezas no lleva características. Si seguís, se quitan.',
        confirmLabel: 'Quitar',
        confirmVariant: 'delete',
      })
      .subscribe((confirmed) => {
        if (confirmed) {
          this.facade.clearVariants();
          // El stock pudo cambiar al juntar las opciones.
          this.applyBasicFields({
            ...value,
            finishedStock: this.facade.basicFieldsValue.finishedStock,
          });
          this.syncBasicFields();
        } else {
          // Vuelve a mostrar lo que había.
          this.syncBasicFields();
        }
        this.cdr.markForCheck();
      });
  }

  private changesTo3dWithColor(value: ProductFormBasicFieldsValue): boolean {
    const is3d =
      value.type === ProductType.FDM || value.type === ProductType.RESINA;
    return (
      is3d &&
      value.type !==
        (this.basicFields?.type ?? this.facade.form.controls.type.value) &&
      this.facade.form.controls.characteristics.value.some(
        (entry) => entry.characteristicId === COLOR_CHARACTERISTIC_ID,
      )
    );
  }

  private confirmDropColor(value: ProductFormBasicFieldsValue): void {
    this.formDialogs
      .openConfirm({
        title: 'Quitar color',
        message:
          'En 3D el color todavía no se puede elegir como característica. Si seguís, se quita.',
        confirmLabel: 'Quitar',
        confirmVariant: 'delete',
      })
      .subscribe((confirmed) => {
        if (confirmed) {
          this.facade.removeColorCharacteristic();
          this.applyBasicFields({
            ...value,
            finishedStock: this.facade.basicFieldsValue.finishedStock,
          });
        }
        this.syncBasicFields();
        this.cdr.markForCheck();
      });
  }

  private applyBasicFields(value: ProductFormBasicFieldsValue): void {
    const previousType = this.basicFields?.type;
    this.basicFields = value;
    this.facade.patchBasicFields(value);
    if (previousType !== value.type) {
      // El facade ya actualiza el tipo del panel (handleTypeChange).
      if (!this.product) {
        this.openCostBlocks(['Impresión', 'Mano de obra', 'Insumos']);
      }
    }
    this.syncComponentsValue();
    this.cdr.markForCheck();
  }

  selectMobileType(type: ProductType): void {
    const current =
      this.basicFieldsSection?.readValue() ??
      this.basicFields ??
      this.facade.basicFieldsValue;
    this.onBasicFieldsChange({ ...current, type });
  }

  shortTypeLabel(type: ProductType): string {
    return PRODUCT_TYPE_LABELS[type] ?? type;
  }

  toggleAcc(key: AccordionKey): void {
    if (!this.isMobile()) return;
    switch (key) {
      case 'datos':
        this.accDatos = !this.accDatos;
        break;
      case 'piezas':
        this.accPiezas = !this.accPiezas;
        break;
      case 'produccion':
        this.accProduccion = !this.accProduccion;
        break;
      case 'media':
        this.accMedia = !this.accMedia;
        break;
      case 'precio':
        this.accPrecio = !this.accPrecio;
        break;
    }
    this.cdr.markForCheck();
  }

  get productionSummary(): string {
    const grams = Number(this.facade.form.controls.grams.value) || 0;
    const hours = Number(this.facade.form.controls.printTimeHours.value) || 0;
    const parts: string[] = [];
    if (grams > 0) parts.push(`${grams} g`);
    if (hours > 0) {
      const hoursLabel = new Intl.NumberFormat('es-AR', {
        maximumFractionDigits: 2,
      }).format(hours);
      parts.push(`${hoursLabel} h`);
    }
    return parts.join(' · ') || 'Sin datos';
  }

  get mediaSummary(): string {
    const images = this.facade.form.controls.images.value?.length ?? 0;
    const files = this.facade.form.controls.attachments.value?.length ?? 0;
    const parts: string[] = [];
    if (images > 0) {
      parts.push(images === 1 ? '1 foto' : `${images} fotos`);
    }
    if (files > 0) {
      parts.push(files === 1 ? '1 archivo' : `${files} archivos`);
    }
    return parts.join(' · ') || 'Sin archivos';
  }

  get componentsSummary(): string {
    const n = this.facade.components.length;
    if (n <= 0) return 'Sin piezas';
    return n === 1 ? '1 pieza' : `${n} piezas`;
  }

  onCategoriesChange(categoryIds: string[]): void {
    this.categoryIds = categoryIds;
    this.facade.patchCategoryIds(categoryIds);
    this.cdr.markForCheck();
  }

  onComponentsChange(value: ProductFormComponentsValue): void {
    this.componentsValue = value;
    this.facade.patchComponentsValue(value);
    this.cdr.markForCheck();
  }

  get showFdm3mfImport(): boolean {
    return this.productType === ProductType.FDM && !this.facade.includesPieces;
  }

  /** Aviso del pie sobre el archivo de Bambu; vacío si no hay ninguno. */
  get footer3mfHint(): string {
    if (!this.showFdm3mfImport) return '';
    const attachments = this.facade.form.controls.attachments.value ?? [];
    const read = this.session3mfFile;
    // «Volver a leer» un .gcode.3mf guardado antes: ese sí está adjunto.
    const notStored =
      !!read &&
      isGcodeFileName(read.name) &&
      !(this.session3mfStored && this.existing3mfAttachment);
    if (notStored) return GCODE_READ_ONLY_HINT;
    const attached =
      !!this.upload3mfPending ||
      attachments.some((item) => /\.3mf$/i.test(item.name || ''));
    return attached
      ? 'El archivo queda adjunto al producto para reimprimir'
      : '';
  }

  /** El .3mf de la tarjeta: el último subido desde ahí o el primero. */
  get existing3mfAttachment(): ProductAttachment | null {
    const stored = (
      this.facade.form.controls.attachments.value ?? []
    ).filter((item) => /\.3mf$/i.test(item.name || ''));
    return (
      stored.find((item) => item.id === this.card3mfId) ?? stored[0] ?? null
    );
  }

  on3mfFileRead({ alreadyStored }: { alreadyStored: boolean }): void {
    this.read3mfCount++;
    this.upload3mfError = '';
    this.session3mfAttachmentId = alreadyStored
      ? (this.existing3mfAttachment?.id ?? null)
      : null;
    this.cdr.markForCheck();
  }

  /** Quita del formulario; se guarda con «Guardar cambios». */
  remove3mfAttachment(): void {
    const id = this.session3mfAttachmentId ?? this.existing3mfAttachment?.id;
    const control = this.facade.form.controls.attachments;
    control.setValue((control.value ?? []).filter((item) => item.id !== id));
    this.cdr.markForCheck();
  }

  private forget3mfIfRemoved(attachments: ProductAttachment[]): void {
    const id = this.session3mfAttachmentId;
    if (!id || attachments.some((item) => item.id === id)) return;
    this.session3mfAttachmentId = null;
    this.session3mfFile = null;
    this.session3mfStored = false;
    this.attached3mfFile = null;
    this.import3mf?.reset();
  }

  /** Sube el .3mf y ocupa el lugar del que mostraba la tarjeta. */
  private upload3mf(file: File): void {
    const turn = ++this.upload3mfTurn;
    const read = this.read3mfCount;
    const replacedId = this.existing3mfAttachment?.id;
    this.upload3mfError = '';
    this.upload3mfPending = this.facade.uploadProductAttachment(file).then(
      (meta) => {
        if (turn !== this.upload3mfTurn) return true;
        this.upload3mfPending = null;
        const added = { id: createProductAttachmentId(), ...meta };
        const control = this.facade.form.controls.attachments;
        const list = control.value ?? [];
        this.card3mfId = added.id;
        if (read === this.read3mfCount) this.session3mfAttachmentId = added.id;
        control.setValue(
          list.some((item) => item.id === replacedId)
            ? list.map((item) => (item.id === replacedId ? added : item))
            : [...list, added],
        );
        this.cdr.markForCheck();
        return true;
      },
      (err: unknown) => {
        if (turn !== this.upload3mfTurn) return true;
        this.upload3mfPending = null;
        // Elegir una placa vuelve a intentar.
        this.attached3mfFile = null;
        this.upload3mfError = FileUploadSession.uploadError(err);
        this.cdr.markForCheck();
        return false;
      },
    );
  }

  get saved3mfColorCount(): number {
    const lines = this.facade.form.controls.filamentLines.value ?? [];
    return lines.filter((row) => (Number(row.grams) || 0) > 0 || !!row.colorId)
      .length;
  }

  on3mfApplied(payload: ProductForm3mfApplyPayload): void {
    this.applying3mf = true;
    const kept = keepsLoadedGrams(
      payload.filaments,
      this.facade.form.controls.filamentLines.value,
    );
    apply3mfResultToProductForm(this.facade.form, {
      filaments: payload.filaments,
      printTimeHours: payload.printTimeHours,
      purgeGrams: payload.purgeGrams,
      colorChanges: payload.colorChanges,
    });

    const hasHours = payload.result.printHours != null;
    this.sourcedFrom3mf = kept
      ? {
          ...this.sourcedFrom3mf,
          printHours: hasHours || this.sourcedFrom3mf.printHours,
        }
      : {
          filaments: payload.result.sliced,
          printHours: hasHours,
          purge: payload.purgeGrams != null && payload.purgeGrams > 0,
        };
    this.session3mfFile = payload.file;
    this.session3mfStored = payload.alreadyStored;
    this.applying3mf = false;

    if (
      !payload.alreadyStored &&
      !isGcodeFileName(payload.file.name) &&
      this.attached3mfFile !== payload.file
    ) {
      this.attached3mfFile = payload.file;
      this.upload3mf(payload.file);
    }
    this.userEdited = true;
    this.cdr.markForCheck();
  }

  /** Nombre que se ve en el formulario (puede estar más fresco que el del facade). */
  get currentProductName(): string {
    return this.basicFieldsSection?.readValue().name ?? this.facade.name;
  }

  /** Categorías cargadas hoy: las piezas generadas desde el .3mf las heredan. */
  get currentProductCategoryIds(): string[] {
    return this.currentCategoryIds();
  }

  onPiecesGenerated(payload: ProductForm3mfPiecesPayload): void {
    this.comboRequested.emit(
      buildComboPresetFromPieces(
        payload.pieces,
        payload.baseName,
        payload.categoryIds,
      ),
    );
  }

  /** Carga el preset (combo de piezas) sobre el formulario vacío de «Nuevo producto». */
  private applyPreset(preset: ProductFormPreset): void {
    // El combo todavía no se guardó: salir pregunta si descartar. Se marca antes
    // de cargarlo para que el preset no pase a ser el punto de comparación.
    this.userEdited = true;
    this.facade.patchBasicFields({
      ...this.facade.basicFieldsValue,
      type: preset.type,
      name: preset.name,
    });
    this.facade.patchCategoryIds(preset.categoryIds);
    this.facade.patchComponentsValue({
      components: preset.components,
      assemblyTimeHours: 0,
    });
    this.syncBasicFields();
    this.syncCategoryIds();
    this.syncComponentsValue();
    this.accPiezas = true;
  }

  private syncBasicFields(): void {
    this.basicFields = this.facade.basicFieldsValue;
  }

  private syncCategoryIds(): void {
    this.categoryIds = this.facade.categoryIdsValue;
  }

  private syncComponentsValue(): void {
    this.componentsValue = this.facade.componentsValue;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.facade.destroy();
  }

  async onSubmit(): Promise<void> {
    // Una foto a medio editar no se pierde en silencio: se frena y se avisa.
    if (this.mediaSection?.hasUnsavedPhotoEdit) {
      this.accMedia = true;
      this.cdr.markForCheck();
      this.mediaSection.warnUnsavedPhotoEdit();
      return;
    }
    // Guardar en medio de la subida dejaría el archivo viejo.
    if (this.upload3mfPending) {
      this.facade.savingAttachments = true;
      this.cdr.markForCheck();
      let uploaded = true;
      while (this.upload3mfPending) uploaded = await this.upload3mfPending;
      this.facade.savingAttachments = false;
      this.cdr.markForCheck();
      // Falló: se frena para que se vea el error; volver a guardar sigue igual.
      if (!uploaded) return;
    }
    if (!(await this.mediaSection?.ensureUploads())) {
      return;
    }

    this.flushSectionValues();
    if (!this.canSave) {
      this.goToMissing(this.missingFields[0]);
      return;
    }
    this.openBlocksForMissing();
    const materialError = this.facade.printedMaterialError;
    if (materialError) {
      this.clientError = materialError;
      this.cdr.markForCheck();
      return;
    }

    this.clientError = '';
    this.save.emit(this.facade.buildSubmitPayload());
  }

  private flushSectionValues(): void {
    if (this.basicFieldsSection) {
      this.facade.patchBasicFields(this.basicFieldsSection.readValue());
    }

    this.facade.patchComponentsValue(
      this.componentsSection?.readValue() ?? this.facade.componentsValue,
    );

    if (this.categoriesSection) {
      this.facade.patchCategoryIds(this.categoriesSection.readValue());
    }
  }
}
