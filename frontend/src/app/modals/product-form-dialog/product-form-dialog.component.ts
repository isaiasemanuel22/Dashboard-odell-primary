import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';
import { UnsavedDialogRegistry } from '../unsaved-dialog-guard';
import {
  CreateProductPayload,
  Product,
  UpdateProductPayload,
} from '../../core/models';
import { BreakpointService } from '../../core/services/breakpoint.service';
import { ProductsService } from '../../core/services/products.service';
import { FormDialogShellComponent } from '../form-dialog-shell/form-dialog-shell.component';
import { MobileFormShellComponent } from '../../components/mobile-form-shell/mobile-form-shell.component';
import { confirmMobileFormDiscard } from '../../components/mobile-form-shell/confirm-mobile-form-discard';
import type { MobileDockAction } from '../../components/mobile-dock/mobile-dock.component';
import { extractApiErrorMessage } from '../../shared/utils/api-error';
import { ProductFormComponent } from '../../pages/products/product-form/product-form.component';
import type { ProductFormPreset } from '../../pages/products/product-form/product-form.view-model';
import { ProductFormMissingSummaryComponent } from '../../pages/products/product-form/product-form-missing-summary.component';
import { ProductFormPricingFacade } from '../../pages/products/product-form/store/product-form-pricing/product-form-pricing.facade';
import { CatalogFacade } from '../../store/catalog/catalog.facade';
import { FormDialogService } from '../form-dialog.service';

export interface ProductFormDialogData {
  product: Product | null;
  /** Valores iniciales al crear (combo armado desde un .3mf con varias placas). */
  preset?: ProductFormPreset | null;
}

@Component({
  standalone: true,
  imports: [
    FormDialogShellComponent,
    MobileFormShellComponent,
    ProductFormComponent,
    ProductFormMissingSummaryComponent,
  ],
  template: `
    <app-form-dialog-shell
      [title]="dialogTitle"
      [subtitle]="dialogSubtitle"
      size="xl"
      [stickyHeader]="true"
      (close)="cancel()"
    >
      @if (isMobile()) {
        <db-mobile-form-shell
          [title]="dialogTitle"
          [dockActions]="mobileDockActions"
          [dockSecondaryFixed]="true"
          discardEntityLabel="el producto"
          [isDirty]="!!form?.hasUnsavedChanges()"
          (close)="forceClose()"
          (dockAction)="onMobileDockAction($event)"
        >
          <app-product-form
            [product]="product"
            [preset]="preset"
            [loading]="loading"
            [error]="error"
            [hideFooter]="true"
            (save)="save($event)"
            (comboRequested)="openCombo($event)"
            (cancel)="cancel()"
          />
          @let priceHint = dockPriceHint;
          @if (missingItems.length) {
            <div dockHint data-discard-safe>
              <app-product-form-missing-summary
                [items]="missingItems"
                [note]="form?.missingNote ?? ''"
                (select)="form?.goToMissing($event)"
              />
              @if (priceHint) {
                <p class="product-form-dialog__dock-hint">
                  {{ priceHint }}<span
                    [class.product-form-dialog__margin--loss]="dockMargin < 0"
                    [class.product-form-dialog__margin--gain]="dockMargin > 0"
                    >{{ dockMarginText }}</span
                  >
                </p>
              }
            </div>
          } @else if (priceHint) {
            <p dockHint class="product-form-dialog__dock-hint" role="status">
              {{ priceHint
              }}<span
                [class.product-form-dialog__margin--loss]="dockMargin < 0"
                [class.product-form-dialog__margin--gain]="dockMargin > 0"
                >{{ dockMarginText }}</span
              >
            </p>
          } @else if (form?.show3mfFooterHint) {
            <p dockHint class="product-form-dialog__dock-hint">
              El .3mf queda adjunto al producto para reimprimir
            </p>
          }
        </db-mobile-form-shell>
      } @else {
        <app-product-form
          [product]="product"
          [preset]="preset"
          [loading]="loading"
          [error]="error"
          (save)="save($event)"
          (comboRequested)="openCombo($event)"
          (cancel)="cancel()"
        />
      }
    </app-form-dialog-shell>
  `,
  styles: [
    `
      .product-form-dialog__dock-hint {
        margin: 4px 0 0;
        text-align: center;
        font-size: 12px;
        color: #5b7083;
      }
      .product-form-dialog__margin--gain {
        color: #059669;
        font-weight: 700;
      }
      .product-form-dialog__margin--loss {
        color: #dc2626;
        font-weight: 700;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFormDialogComponent implements OnInit {
  private readonly productsService = inject(ProductsService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(DialogRef<Product>);
  private readonly data = inject<ProductFormDialogData>(DIALOG_DATA);
  private readonly breakpoint = inject(BreakpointService);
  private readonly router = inject(Router);
  private readonly unsavedRegistry = inject(UnsavedDialogRegistry);
  private readonly pricingStore = inject(ProductFormPricingFacade);
  private readonly catalog = inject(CatalogFacade);

  @ViewChild(ProductFormComponent) form?: ProductFormComponent;
  @ViewChild(MobileFormShellComponent)
  private mobileShell?: MobileFormShellComponent;

  private layoutMobile = this.breakpoint.isMobile();

  /**
   * Cambiar de layout (mobile/escritorio) destruye y recrea el formulario: se
   * pierden los cambios y vuelve a «Precio fijo». Con cambios sin guardar el
   * layout se queda como estaba hasta cerrar.
   */
  readonly isMobile = (): boolean => {
    const now = this.breakpoint.isMobile();
    if (now !== this.layoutMobile && !this.form?.hasUnsavedChanges()) {
      this.layoutMobile = now;
    }
    return this.layoutMobile;
  };

  product: Product | null = null;
  preset: ProductFormPreset | null = null;
  loading = false;
  error = '';
  private closing = false;
  private confirmingDiscard = false;

  get dialogTitle(): string {
    return this.product ? 'Editar producto' : 'Nuevo producto';
  }

  get dialogSubtitle(): string {
    return this.isMobile()
      ? ''
      : 'El precio se calcula solo a medida que cargás material y tiempos';
  }

  /** Campos que faltan para guardar: mismo aviso que el pie de escritorio. */
  get missingItems(): string[] {
    return this.form?.missingFields ?? [];
  }

  /** «Precio $ X · margen Y %» para la barra fija (el precio no se ve mientras se carga). */
  get dockPriceHint(): string {
    const summary = this.form?.dockPriceSummary;
    if (!summary) return '';
    return `Precio ${summary.label}`;
  }

  get dockMargin(): number {
    return this.form?.dockPriceSummary?.margin ?? 0;
  }

  /** « · margen total Y %»: va aparte para pintarlo verde (ganancia) o rojo (pérdida). */
  get dockMarginText(): string {
    const margin = this.form?.dockPriceSummary?.margin;
    return margin == null ? '' : ` · margen total ${margin}\u00a0%`;
  }

  get mobileDockActions(): MobileDockAction[] {
    const form = this.form;
    const facade = form?.facade;
    const savingFiles = !!(
      facade?.savingImages || facade?.savingAttachments
    );
    // Misma regla que el botón de escritorio: todos los obligatorios.
    const canSave = !!form && form.canSave;
    return [
      {
        id: 'cancel',
        label: 'Cancelar',
        kind: 'secondary',
        disabled: this.loading || savingFiles,
      },
      {
        id: 'save',
        label: savingFiles
          ? 'Subiendo archivos...'
          : this.loading
            ? 'Guardando...'
            : `${this.product ? 'Guardar cambios' : 'Crear producto'}${this.form?.dockPriceSummary ? ` · ${this.form.dockPriceSummary.label}` : ''}`,
        kind: 'primary',
        disabled: this.loading || savingFiles || !canSave,
        loading: this.loading || savingFiles,
      },
    ];
  }

  onMobileDockAction(id: string): void {
    if (id === 'cancel') {
      this.cancel();
      return;
    }
    if (id === 'save') {
      void this.form?.onSubmit();
    }
  }

  ngOnInit(): void {
    this.product = this.data.product;
    this.preset = this.data.preset ?? null;
    this.resetState();
    this.pricingStore.vm$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cdr.markForCheck());
    this.dialogRef.disableClose = true;
    // Navegar (atrás del navegador, etc.) con cambios sin guardar pregunta
    // "¿descartar?" vía guard de ruta; si se confirma, el diálogo se cierra.
    const unregister = this.unsavedRegistry.register(
      () => !this.closing && !!this.form?.hasUnsavedChanges(),
      'el producto',
    );
    this.destroyRef.onDestroy(unregister);
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.forceClose());
    this.dialogRef.backdropClick
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cancel());
    this.dialogRef.keydownEvents
      .pipe(
        filter((event) => event.key === 'Escape'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        event.preventDefault();
        this.cancel();
      });
  }

  save(payload: CreateProductPayload | UpdateProductPayload): void {
    this.loading = true;
    this.error = '';
    this.cdr.markForCheck();

    const request = this.product
      ? this.productsService.updateProduct(this.product.id, payload)
      : this.productsService.createProduct(payload as CreateProductPayload);

    request.subscribe({
      next: (saved) => {
        this.loading = false;
        this.closing = true;
        this.dialogRef.close(saved);
      },
      error: (err) => {
        this.loading = false;
        this.error = extractApiErrorMessage(err, 'Error al guardar el producto');
        this.cdr.markForCheck();
      },
    });
  }

  /**
   * «Generar todas las placas»: las piezas ya están creadas; este formulario se
   * cierra y se abre el del combo precargado (no se guarda solo).
   */
  openCombo(preset: ProductFormPreset): void {
    this.forceClose();
    this.formDialogs.openProduct(null, preset).subscribe((saved) => {
      if (saved) {
        this.catalog.upsertProduct(saved);
        this.catalog.productCreated();
      }
    });
  }

  forceClose(): void {
    if (this.closing) return;
    this.closing = true;
    this.dialogRef.close();
  }

  cancel(): void {
    if (this.closing || this.confirmingDiscard) return;

    if (this.isMobile() && this.mobileShell) {
      this.mobileShell.requestClose();
      return;
    }

    this.confirmingDiscard = true;
    confirmMobileFormDiscard(this.formDialogs, {
      hasChanges: !!this.form?.hasUnsavedChanges(),
      entityLabel: 'el producto',
    }).subscribe((confirmed) => {
      this.confirmingDiscard = false;
      if (confirmed) this.forceClose();
    });
  }

  private resetState(): void {
    this.loading = false;
    this.error = '';
    this.cdr.markForCheck();
  }
}
