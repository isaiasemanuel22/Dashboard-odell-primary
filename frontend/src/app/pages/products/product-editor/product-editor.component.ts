import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  CreateProductPayload,
  Product,
  UpdateProductPayload,
} from '../../../core/models';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { ProductsService } from '../../../core/services/products.service';
import { MobileFormShellComponent } from '../../../components/mobile-form-shell/mobile-form-shell.component';
import { confirmMobileFormDiscard } from '../../../components/mobile-form-shell/confirm-mobile-form-discard';
import type { MobileDockAction } from '../../../components/mobile-dock/mobile-dock.component';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { extractApiErrorMessage } from '../../../shared/utils/api-error';
import { ProductFormComponent } from '../product-form/product-form.component';
import type { ProductFormPreset } from '../product-form/product-form.view-model';
import { ProductFormMissingSummaryComponent } from '../product-form/product-form-missing-summary.component';
import { ProductFormPricingFacade } from '../product-form/store/product-form-pricing/product-form-pricing.facade';

/**
 * Alta y edición de un producto: formulario, barra mobile y guardado. Lo usan la
 * pantalla `productos/nuevo` y la ventana que abre el selector de piezas.
 */
@Component({
  selector: 'app-product-editor',
  standalone: true,
  imports: [
    MobileFormShellComponent,
    ProductFormComponent,
    ProductFormMissingSummaryComponent,
  ],
  template: `
    @if (isMobile()) {
      <db-mobile-form-shell
        [title]="dialogTitle"
        [dockActions]="mobileDockActions"
        [dockSecondaryFixed]="true"
        [discardEntityLabel]="confirmOnClose ? 'el producto' : null"
        [isDirty]="!!form?.hasUnsavedChanges()"
        (close)="closed.emit()"
        (dockAction)="onMobileDockAction($event)"
      >
        <app-product-form
          [product]="product"
          [preset]="preset"
          [loading]="loading"
          [error]="error"
          [layout]="layout"
          [hideFooter]="true"
          (save)="save($event)"
          (comboRequested)="comboRequested.emit($event)"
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
        } @else if (form?.footer3mfHint) {
          <p dockHint class="product-form-dialog__dock-hint">
            {{ form?.footer3mfHint }}
          </p>
        }
      </db-mobile-form-shell>
    } @else {
      <app-product-form
        [layout]="layout"
        [product]="product"
        [preset]="preset"
        [loading]="loading"
        [error]="error"
        (save)="save($event)"
        (comboRequested)="comboRequested.emit($event)"
        (cancel)="cancel()"
      />
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        min-width: 0;
        min-height: 0;
      }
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
export class ProductEditorComponent implements OnInit {
  private readonly productsService = inject(ProductsService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly breakpoint = inject(BreakpointService);
  private readonly pricingStore = inject(ProductFormPricingFacade);

  @Input() product: Product | null = null;
  /** Valores iniciales al crear (combo armado desde un .3mf con varias placas). */
  @Input() preset: ProductFormPreset | null = null;
  @Input() layout: 'dialog' | 'page' = 'dialog';
  /** En la pantalla lo pregunta el guard de ruta; en la ventana, acá. */
  @Input() confirmOnClose = true;

  @Output() saved = new EventEmitter<Product>();
  @Output() closed = new EventEmitter<void>();
  @Output() comboRequested = new EventEmitter<ProductFormPreset>();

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

  loading = false;
  error = '';
  private confirmingDiscard = false;

  get dialogTitle(): string {
    return this.product ? 'Editar producto' : 'Nuevo producto';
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
    this.pricingStore.vm$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cdr.markForCheck());
  }

  hasUnsavedChanges(): boolean {
    return !!this.form?.hasUnsavedChanges();
  }

  save(payload: CreateProductPayload | UpdateProductPayload): void {
    if (this.loading) return;
    this.loading = true;
    this.error = '';
    this.cdr.markForCheck();

    const request = this.product
      ? this.productsService.updateProduct(this.product.id, payload)
      : this.productsService.createProduct(payload as CreateProductPayload);

    request.subscribe({
      next: (saved) => {
        this.loading = false;
        this.saved.emit(saved);
      },
      error: (err) => {
        this.loading = false;
        this.error = extractApiErrorMessage(err, 'Error al guardar el producto');
        this.cdr.markForCheck();
      },
    });
  }

  cancel(): void {
    if (this.confirmingDiscard) return;

    if (this.isMobile() && this.mobileShell) {
      this.mobileShell.requestClose();
      return;
    }

    if (!this.confirmOnClose) {
      this.closed.emit();
      return;
    }

    this.confirmingDiscard = true;
    confirmMobileFormDiscard(this.formDialogs, {
      hasChanges: this.hasUnsavedChanges(),
      entityLabel: 'el producto',
    }).subscribe((confirmed) => {
      this.confirmingDiscard = false;
      if (confirmed) this.closed.emit();
    });
  }
}
