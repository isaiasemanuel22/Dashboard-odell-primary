import { DestroyRef, Injectable, inject } from '@angular/core';
import {
  firstValueFrom,
  merge,
  skip,
  Subject,
  Subscription,
  takeUntil,
} from 'rxjs';
import {
  Characteristic,
  CreateProductPayload,
  ImpresoWithCost,
  Product,
  ProductType,
  UpdateProductPayload,
  isProductType3D,
} from '../../../core/models';
import { CatalogFacade } from '../../../store/catalog/catalog.facade';
import { SettingsFacade } from '../../../store/settings/settings.facade';
import { ProductFormPricingFacade } from './store/product-form-pricing/product-form-pricing.facade';
import { SuppliesFacade } from '../../../store/supplies/supplies.facade';
import { CharacteristicsService } from '../../../core/services/characteristics.service';
import {
  separatingEntries,
  effectiveStock,
  effectivePrices,
  stockTotal,
  variantPayload,
  dropFromStock,
} from './sections/product-form-characteristics/product-form-characteristics.util';
import { COLOR_CHARACTERISTIC_ID } from '../../../shared/utils/product-variants.util';
import { RealtimeService } from '../../../core/services/realtime.service';
import { ImpresosFacade } from '../../../store/impresos/impresos.facade';
import { MediaUploadService } from '../../../core/services/media-upload.service';
import { ImpresosService } from '../../../core/services/impresos.service';
import { ProductPayloadBuilderService } from './services/product-payload-builder.service';
import {
  ProductFormGroup,
  ProductFormState,
  ProductFormStateManagerService,
} from './services/product-form-state-manager.service';
import { normalizeProductComponents, sumComponentsProductionMetrics } from '../../../shared/utils/product.helpers';
import {
  createEmptyEstampadoPressCycle,
  createEmptyEstampadoPrint,
} from '../../../shared/utils/estampado.helpers';
import {
  estampadoMissingLabels,
  fixedPriceMissingLabels,
} from '../../../shared/utils/form-missing.util';
import {
  createEmptyFdmFilamentLine,
  hasValidFdmFilamentInput,
  storedFdmFilaments,
  totalFdmFilamentGrams,
} from '../../../shared/utils/fdm.helpers';
import { productTypeOptions } from '../../../shared/utils/select-options';
import type {
  DbAttachmentUploadFn,
  DbFileUploadFn,
} from '@dashboard-form';
import { ProductFormPricingService } from './product-form-pricing.service';
import { applyProductDraft, type ProductDraft } from './product-form-draft';
import { ProductFormBasicFieldsValue } from './sections/product-form-basic-fields.component';
import { ProductFormComponentsValue } from './sections/product-form-components-section.component';
import {
  formCategoryIds,
  formComponents,
  formIncludesPieces,
  formType,
  isForm3D,
  isFormCombo,
  isFormEstampado,
  isFormFdm,
  isFormResina,
  showFormComponentsSection,
  showFormGenericSizeField,
  showFormIncludesPiecesCheckbox,
  showFormProductionFields,
  usesFormPieceAssembly,
} from './product-form.view-model';

@Injectable()
export class ProductFormFacade {
  private readonly stateManager = inject(ProductFormStateManagerService);
  private readonly pricing = inject(ProductFormPricingService);
  private readonly payloadBuilder = inject(ProductPayloadBuilderService);
  private readonly impresosService = inject(ImpresosService);
  private readonly mediaUpload = inject(MediaUploadService);
  private readonly catalogFacade = inject(CatalogFacade);
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly suppliesFacade = inject(SuppliesFacade);
  private readonly pricingStore = inject(ProductFormPricingFacade);
  private readonly characteristicsService = inject(CharacteristicsService);
  private readonly impresosFacade = inject(ImpresosFacade);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly destroy$ = new Subject<void>();

  readonly productTypeOptions = productTypeOptions();
  readonly form: ProductFormGroup = this.stateManager.buildFormGroup(
    this.stateManager.createInitialState(),
  );

  catalogProducts: Product[] = [];
  impresos: ImpresoWithCost[] = [];
  /** Características de Ajustes (§31). */
  characteristicCatalog: Characteristic[] = [];
  readonly characteristicsSync$ = new Subject<void>();
  product: Product | null = null;

  legacyImagesNotice = '';
  savingImages = false;
  imageUploadError = '';
  savingAttachments = false;
  attachmentUploadError = '';

  private catalogSubscription: Subscription | null = null;
  private lastPricingType: ProductType | null = null;
  /** El borrador trae sus piezas: no volver a poner las del producto. */
  private draftComponents = false;
  readonly basicFieldsSync$ = new Subject<void>();
  readonly categoryIdsSync$ = new Subject<void>();
  readonly componentsSync$ = new Subject<void>();

  readonly uploadProductImage: DbFileUploadFn = (file) =>
    firstValueFrom(this.mediaUpload.uploadProductImage(file));

  readonly uploadProductAttachment: DbAttachmentUploadFn = (file) =>
    firstValueFrom(this.mediaUpload.uploadProductAttachment(file));

  init(product: Product | null): void {
    this.product = product;
    this.pricingStore.reset();
    this.syncPricingContext();
    this.pricing.init();
    this.setupFormSubscriptions();
    this.loadCatalog();

    if (!this.settingsFacade.peekGeneralSettings()) {
      this.settingsFacade.load();
    }

    this.suppliesFacade.load(false);

    this.loadImpresos();
    this.loadCharacteristics();
    this.watchExternalChanges();

    if (product) {
      this.resetForm();
    }

    this.pricingStore.setProductType(formType(this.form));
  }

  /** Carga un borrador sobre el producto de hoy (o uno nuevo). Va después de `init`. */
  applyDraft(draft: ProductDraft): void {
    this.draftComponents = !!draft.changes.components;
    const start = this.product
      ? this.stateManager.loadFromProduct(this.product, this.catalogProducts)
      : this.stateManager.createInitialState();
    this.applyState(applyProductDraft(start, draft));
    if (draft.price) this.pricing.restoreDraftPrice(draft.price);
    if (draft.changes.type) this.pricingStore.setCatalogPrice(null);
    this.pricingStore.setProductType(formType(this.form));
    this.pricing.scheduleCostCalculation();
  }

  setProduct(product: Product | null): void {
    this.product = product;
    this.syncPricingContext();
    this.resetForm();
  }

  destroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.catalogSubscription?.unsubscribe();
    this.pricing.destroy();
    this.pricingStore.reset();
  }

  get type(): ProductType {
    return formType(this.form);
  }

  get name(): string {
    return this.form.controls.name.value;
  }

  get basicFieldsValue(): ProductFormBasicFieldsValue {
    const v = this.form.getRawValue();
    return {
      type: v.type,
      name: v.name,
      description: v.description,
      published: v.published,
      includesPieces: v.includesPieces,
      finishedStock: v.finishedStock,
      preferredPrinterId: v.preferredPrinterId,
    };
  }

  patchBasicFields(value: ProductFormBasicFieldsValue): void {
    const current = this.basicFieldsValue;
    const patch: Record<string, unknown> = {};
    if (current.type !== value.type) patch['type'] = value.type;
    if (current.name !== value.name) patch['name'] = value.name;
    if (current.description !== value.description) {
      patch['description'] = value.description;
    }
    if (current.published !== value.published) patch['published'] = value.published;
    // Un combo siempre arma piezas: el checkbox oculto de la sección no manda.
    // Si no, escribir el nombre apagaba includesPieces y vaciaba las piezas.
    const nextIncludesPieces =
      value.type === ProductType.COMBO ? true : value.includesPieces;
    if (current.includesPieces !== nextIncludesPieces) {
      patch['includesPieces'] = nextIncludesPieces;
    }
    if (current.finishedStock !== value.finishedStock) {
      patch['finishedStock'] = value.finishedStock;
    }
    if (current.preferredPrinterId !== value.preferredPrinterId) {
      patch['preferredPrinterId'] = value.preferredPrinterId;
    }
    if (Object.keys(patch).length === 0) return;
    this.form.patchValue(patch);
  }

  get categoryIdsValue(): string[] {
    return this.form.controls.categoryIds.value;
  }

  patchCategoryIds(categoryIds: string[]): void {
    this.form.patchValue({ categoryIds }, { emitEvent: false });
  }

  get componentsValue(): ProductFormComponentsValue {
    const v = this.form.getRawValue();
    return {
      components: v.components,
      assemblyTimeHours: v.assemblyTimeHours,
    };
  }

  patchComponentsValue(value: ProductFormComponentsValue): void {
    const current = this.componentsValue;
    const componentsChanged =
      JSON.stringify(current.components) !== JSON.stringify(value.components);
    const hoursChanged =
      Number(current.assemblyTimeHours) !== Number(value.assemblyTimeHours);
    if (!componentsChanged && !hoursChanged) return;
    this.form.patchValue({
      ...(componentsChanged ? { components: value.components } : {}),
      ...(hoursChanged ? { assemblyTimeHours: value.assemblyTimeHours } : {}),
    });
  }

  get includesPieces(): boolean {
    return formIncludesPieces(this.form);
  }

  get categoryIds(): string[] {
    return formCategoryIds(this.form);
  }

  get components() {
    return formComponents(this.form);
  }

  get filamentType() {
    return this.form.controls.filamentType.value;
  }

  get isCombo() {
    return isFormCombo(this.form);
  }

  get isEstampado() {
    return isFormEstampado(this.form);
  }

  get usesPieceAssembly() {
    return usesFormPieceAssembly(this.form);
  }

  get showIncludesPiecesCheckbox() {
    return showFormIncludesPiecesCheckbox(this.form);
  }

  get showProductionFields() {
    return showFormProductionFields(this.form);
  }

  get showGenericSizeField() {
    return showFormGenericSizeField(this.form);
  }

  get showComponentsSection() {
    return showFormComponentsSection(this.form);
  }

  get is3D() {
    return isForm3D(this.form);
  }

  get isFdm() {
    return isFormFdm(this.form);
  }

  get isResina() {
    return isFormResina(this.form);
  }

  /** Saca las características (combo o producto con piezas, §31). */
  clearVariants(): void {
    const separating = separatingEntries(
      this.form.controls.characteristics.value,
      this.characteristicCatalog,
    );
    // El stock repartido queda como total del producto.
    if (separating.length) {
      this.form.controls.finishedStock.setValue(
        stockTotal(
          effectiveStock(this.form.controls.variantStock.value, separating),
        ),
      );
    }
    this.form.patchValue({
      characteristics: [],
      variantStock: [],
      variantPrices: [],
    });
  }

  /** Saca solo «Color»; el stock de sus opciones se junta (§31). */
  removeColorCharacteristic(): void {
    const characteristics = this.form.controls.characteristics.value;
    const before = separatingEntries(characteristics, this.characteristicCatalog);
    const next = characteristics.filter(
      (entry) => entry.characteristicId !== COLOR_CHARACTERISTIC_ID,
    );
    if (before.some((e) => e.characteristicId === COLOR_CHARACTERISTIC_ID)) {
      const stock = effectiveStock(
        this.form.controls.variantStock.value,
        before,
      );
      this.form.controls.finishedStock.setValue(stockTotal(stock));
      this.form.controls.variantStock.setValue(
        dropFromStock(stock, COLOR_CHARACTERISTIC_ID),
      );
    }
    this.form.controls.characteristics.setValue(next);
  }

  /** El stock terminado sale de la suma de las opciones (§31). */
  get stockFromVariants(): boolean {
    return (
      !this.usesPieceAssembly &&
      separatingEntries(
        this.form.controls.characteristics.value,
        this.characteristicCatalog,
      ).length > 0
    );
  }

  get hasVariantPrices(): boolean {
    return (
      !this.usesPieceAssembly &&
      effectivePrices(
        this.form.controls.variantPrices.value,
        this.form.controls.characteristics.value,
        this.characteristicCatalog,
      ).length > 0
    );
  }

  private get missingVariantFields(): string[] {
    const characteristics = this.form.controls.characteristics.value;
    const missing = characteristics
      .filter((entry) => !entry.optionIds.length)
      .map((entry) => {
        const name =
          this.characteristicCatalog.find(
            (item) => item.id === entry.characteristicId,
          )?.name ?? 'Color';
        return `opciones de ${name.toLowerCase()}`;
      });
    const prices = effectivePrices(
      this.form.controls.variantPrices.value,
      characteristics,
      this.characteristicCatalog,
    );
    if (prices.some((item) => !(item.price > 0))) {
      missing.push('precio en «Otros precios»');
    }
    return missing;
  }

  get printedMaterialError(): string | null {
    if (!this.is3D || this.usesPieceAssembly) return null;

    // FDM: gramos y tipo viven en filamentLines (la tabla), no en grams top-level.
    if (this.isFdm) {
      if (hasValidFdmFilamentInput(this.form.controls.filamentLines.value)) {
        return null;
      }
    } else if (this.isResina) {
      const grams = Number(this.form.controls.grams.value) || 0;
      const resinType = String(this.form.controls.resinType.value ?? '').trim();
      if (grams > 0 && resinType) {
        return null;
      }
    } else {
      return null;
    }

    return 'Indicá los gramos y el tipo de material. El costo de un producto de impresión 3D sale de eso. No se puede guardar solo con el precio.';
  }

  /** Obligatorios que hoy solo se avisan al guardar; se listan en "Faltan". */
  get missingRequiredFields(): string[] {
    const missing: string[] = [];
    if (!this.usesPieceAssembly) missing.push(...this.missingVariantFields);
    if (this.usesPieceAssembly) {
      if (this.isCombo && this.components.length < 1) {
        missing.push('al menos una pieza');
      }
    } else if (this.isFdm) {
      const lines = this.form.controls.filamentLines.value;
      if (!hasValidFdmFilamentInput(lines)) {
        missing.push(totalFdmFilamentGrams(lines) > 0 ? 'tipo de material' : 'gramos');
      }
    } else if (this.isResina) {
      if (!(Number(this.form.controls.grams.value) > 0)) missing.push('mililitros de resina');
      if (!String(this.form.controls.resinType.value ?? '').trim()) {
        missing.push('tipo de resina');
      }
    } else if (this.isEstampado) {
      missing.push(
        ...estampadoMissingLabels(
          this.form.controls.prints.value,
          this.form.controls.supplyLines.value,
        ),
      );
    }
    missing.push(
      ...fixedPriceMissingLabels(
        this.pricing.fixedPriceMode,
        this.pricing.manualUnitPrice,
      ),
    );
    return missing;
  }

  get usesCalculatedPrice(): boolean {
    return this.pricing.isUsingCalculatedPrice;
  }

  get canAutoCalculateCost() {
    return this.pricing.canAutoCalculate();
  }

  get costBreakdown() {
    return this.pricingStore.peekCostBreakdown();
  }

  get profitMargins() {
    return this.pricing.profitMargins;
  }

  get finalPrice() {
    return this.pricingStore.peekPrice();
  }

  get profit() {
    return this.pricingStore.peekProfit();
  }

  buildSubmitPayload(): CreateProductPayload | UpdateProductPayload {
    const pricing = this.pricing.prepareForSubmit();
    const v = this.form.getRawValue();
    const usesPieceAssembly =
      v.type === ProductType.COMBO ||
      v.includesPieces ||
      v.components.length > 0;
    let grams = v.grams;
    let printTimeHours = v.printTimeHours;
    let workTimeHours = v.workTimeHours;
    let totalFilamentGrams = totalFdmFilamentGrams(v.filamentLines);

    if (
      usesPieceAssembly &&
      isProductType3D(v.type) &&
      v.components.length > 0
    ) {
      const metrics = sumComponentsProductionMetrics(
        this.catalogProducts,
        v.components,
        { assemblyTimeHours: v.assemblyTimeHours },
      );
      grams = metrics.grams;
      printTimeHours = metrics.printTimeHours;
      workTimeHours = metrics.workTimeHours;
      if (v.type === ProductType.FDM) {
        totalFilamentGrams = metrics.grams;
      }
    }

    return this.payloadBuilder.buildCreatePayload({
      type: v.type,
      name: v.name,
      description: v.description,
      isCombo: v.type === ProductType.COMBO,
      is3D: isProductType3D(v.type),
      isFdm: v.type === ProductType.FDM,
      isResina: v.type === ProductType.RESINA,
      isEstampado: v.type === ProductType.ESTAMPADO,
      usesPieceAssembly,
      finalPrice: pricing.finalPrice,
      effectiveCost: pricing.effectiveCost,
      suggestedPrice: v.suggestedPrice,
      processMarginPercent: v.processMarginPercent,
      discountPercent: v.discountPercent,
      discountAmount: v.discountAmount,
      categoryIds: v.categoryIds,
      images: v.images,
      attachments: v.attachments,
      published: v.published,
      finishedStock: v.finishedStock,
      components: v.components,
      assemblyTimeHours: v.assemblyTimeHours,
      grams,
      totalFilamentGrams,
      printTimeHours,
      workTimeHours,
      filaments: storedFdmFilaments(v.filamentLines),
      filamentType: v.filamentType,
      filamentLines: v.filamentLines,
      purgeGrams: v.purgeGrams,
      colorChanges: v.colorChanges,
      preferredPrinterId: v.preferredPrinterId,
      resinType: v.resinType,
      colorId: v.colorId,
      washMinutes: v.washMinutes,
      cureMinutes: v.cureMinutes,
      prints: v.prints,
      pressCycles: v.pressCycles,
      supplyLines: v.supplyLines,
      packagingLines: v.packagingLines,
      sumPiecesPackaging: v.sumPiecesPackaging,
      sizeWidthCm: v.sizeWidthCm,
      sizeLengthCm: v.sizeLengthCm,
      sizeHeightCm: v.sizeHeightCm,
      impresos: this.impresos,
      ...variantPayload(
        {
          characteristics: v.characteristics,
          variantStock: v.variantStock,
          variantPrices: v.variantPrices,
        },
        this.characteristicCatalog,
      ),
    });
  }

  /**
   * Cambios hechos en otra ventana (§25.11). Solo recarga las listas: lo que se
   * está cargando no se toca. Los insumos los refresca el layout.
   */
  private watchExternalChanges(): void {
    this.realtime.bindReload(this.destroyRef, 'settings', () => {
      this.settingsFacade.load(true);
      this.impresosFacade.load(true);
      this.characteristicsService.refreshIfLoaded();
    });
    this.realtime.bindReload(this.destroyRef, 'products', () => {
      this.catalogFacade.load(true);
      this.catalogFacade.loadAllProducts(true);
    });

    // skip(1): el valor actual ya lo usa la carga inicial.
    merge(
      this.suppliesFacade.supplies().pipe(skip(1)),
      this.settingsFacade.generalSettings$.pipe(skip(1)),
    )
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.canAutoCalculateCost || this.usesPieceAssembly) {
          this.pricing.scheduleCostCalculation();
        }
      });
  }

  private loadCharacteristics(): void {
    this.characteristicsService
      .watch()
      .pipe(takeUntil(this.destroy$))
      .subscribe((items) => {
        this.characteristicCatalog = items;
        this.characteristicsSync$.next();
      });
    this.characteristicsService
      .refresh()
      .subscribe({ error: () => undefined });
  }

  private setupFormSubscriptions(): void {
    this.form.controls.type.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.handleTypeChange());

    this.form.controls.includesPieces.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe((enabled) => this.pricing.onIncludesPiecesChange(enabled));

    this.form.controls.filamentLines.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe((lines) => {
        // Mantener grams/filamentType top-level alineados con la tabla (payload y otros lectores).
        if (this.isFdm) {
          const total = totalFdmFilamentGrams(lines);
          const primary =
            lines.find(
              (line) => Number(line.grams) > 0 && line.filamentType,
            ) ?? lines[0];
          this.form.patchValue(
            {
              grams: total,
              ...(primary?.filamentType
                ? { filamentType: primary.filamentType }
                : {}),
            },
            { emitEvent: false },
          );
        }
        this.pricing.onProductionFieldChange();
      });

    merge(
      this.form.controls.grams.valueChanges,
      this.form.controls.printTimeHours.valueChanges,
      this.form.controls.workTimeHours.valueChanges,
      this.form.controls.washMinutes.valueChanges,
      this.form.controls.cureMinutes.valueChanges,
      this.form.controls.resinType.valueChanges,
      this.form.controls.prints.valueChanges,
      this.form.controls.pressCycles.valueChanges,
      this.form.controls.supplyLines.valueChanges,
      this.form.controls.packagingLines.valueChanges,
      this.form.controls.sumPiecesPackaging.valueChanges,
      this.form.controls.purgeGrams.valueChanges,
      this.form.controls.preferredPrinterId.valueChanges,
    )
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.pricing.onProductionFieldChange());

    this.form.controls.components.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.pricing.onComponentsChange());

    this.form.controls.assemblyTimeHours.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.pricing.onComponentsChange());
  }

  private handleTypeChange(): void {
    const nextType = formType(this.form);
    if (this.lastPricingType === nextType) return;
    this.lastPricingType = nextType;

    const patch: Partial<ProductFormState> = {};

    if (this.isEstampado && !this.form.controls.prints.value.length) {
      patch.prints = [createEmptyEstampadoPrint()];
      patch.pressCycles = [createEmptyEstampadoPressCycle()];
    }
    if (this.isFdm && !this.form.controls.filamentLines.value.length) {
      patch.filamentLines = [createEmptyFdmFilamentLine()];
    }

    this.form.patchValue(patch, { emitEvent: false });
    // Antes de cambiar el tipo: el precio del tipo anterior no debe sobrevivir.
    this.pricingStore.setCatalogPrice(null);
    this.pricingStore.setProductType(formType(this.form));
    this.pricing.onTypeChange();
  }

  private loadImpresos(): void {
    this.impresosService
      .getImpresos()
      .pipe(takeUntil(this.destroy$))
      .subscribe((items) => {
        this.impresos = items;
        if (this.isEstampado) {
          this.pricing.scheduleCostCalculation();
        }
      });
  }

  private loadCatalog(): void {
    this.catalogSubscription?.unsubscribe();
    this.catalogFacade.loadAllProducts(true);
    this.catalogSubscription = this.catalogFacade.allProducts$.subscribe(
      (products) => {
        this.catalogProducts = products;
        this.syncPricingContext();

        if (this.product) {
          const normalized = normalizeProductComponents(
            this.product.components ?? [],
            this.catalogProducts,
          );
          const currentComponents = this.form.controls.components.value;
          // No pisar piezas que el usuario ya agregó mientras cargaba el catálogo.
          if (
            !this.draftComponents &&
            currentComponents.length === 0 &&
            normalized.length > 0
          ) {
            this.form.patchValue(
              { components: normalized, includesPieces: true },
              { emitEvent: false },
            );
            this.notifyBasicFieldsSync();
          }
          this.notifyComponentsSync();
        }

        if (this.canAutoCalculateCost || this.usesPieceAssembly) {
          this.pricing.scheduleCostCalculation();
        }
      },
    );
  }

  private resetForm(): void {
    const state = this.product
      ? this.stateManager.loadFromProduct(this.product, this.catalogProducts)
      : this.stateManager.createInitialState();
    this.applyState(state);
    this.pricing.scheduleCostCalculation();
  }

  private applyState(state: ProductFormState): void {
    this.lastPricingType = state.type;
    this.stateManager.patchFormFromState(this.form, state);
    this.legacyImagesNotice = state.legacyImagesNotice;
    this.pricing.resetFromState({
      cost: state.cost,
      costBreakdown: state.costBreakdown,
      computedPrice: state.computedPrice,
      appliedMarginPercent: state.appliedMarginPercent,
    });
    this.notifyBasicFieldsSync();
    this.notifyCategoryIdsSync();
    this.notifyComponentsSync();
  }

  private notifyBasicFieldsSync(): void {
    this.basicFieldsSync$.next();
  }

  private notifyCategoryIdsSync(): void {
    this.categoryIdsSync$.next();
  }

  private notifyComponentsSync(): void {
    this.componentsSync$.next();
  }

  private syncPricingContext(): void {
    this.pricing.bind({
      form: this.form,
      catalogProducts: this.catalogProducts,
      product: this.product,
    });
  }
}
