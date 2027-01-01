import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  HostListener,
  Input,
  NgZone,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { catchError, filter, firstValueFrom, map, of, take, timeout } from 'rxjs';
import {
  CreateProductPayload,
  Product,
  Supply,
  UpdateProductPayload,
} from '../../../core/models';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import {
  FormDraft,
  FormDraftService,
} from '../../../core/services/form-draft.service';
import { ProductsService } from '../../../core/services/products.service';
import { DraftBannerComponent } from '../../../components/draft-banner/draft-banner.component';
import { MobileFormShellComponent } from '../../../components/mobile-form-shell/mobile-form-shell.component';
import { confirmMobileFormDiscard } from '../../../components/mobile-form-shell/confirm-mobile-form-discard';
import type { MobileDockAction } from '../../../components/mobile-dock/mobile-dock.component';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { extractApiErrorMessage } from '../../../shared/utils/api-error';
import { selectSuppliesState } from '../../../store/supplies/supplies.selectors';
import { suppliesAdapter } from '../../../store/supplies/supplies.reducer';
import {
  dropMissingSupplies,
  type ProductDraft,
} from '../product-form/product-form-draft';
import { ProductFormComponent } from '../product-form/product-form.component';
import type { ProductFormPreset } from '../product-form/product-form.view-model';
import { ProductFormMissingSummaryComponent } from '../product-form/product-form-missing-summary.component';
import { ProductFormPricingFacade } from '../product-form/store/product-form-pricing/product-form-pricing.facade';

const DRAFT_FORM = 'product';
const NEW_PRODUCT = 'nuevo';
const DRAFT_INTERVAL_MS = 1_000;
/** Al recargar, la página anterior puede tardar en soltar su borrador. */
const OFFERS_RETRY_MS = 1_500;

/**
 * Alta y edición de un producto: formulario, barra mobile y guardado. Lo usan la
 * pantalla `productos/nuevo` y la ventana que abre el selector de piezas.
 */
@Component({
  selector: 'app-product-editor',
  standalone: true,
  imports: [
    DraftBannerComponent,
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
        @if (offer; as draft) {
          <app-draft-banner
            [title]="offerTitle(draft)"
            [notes]="offerNotes(draft)"
            [busy]="recovering"
            (recover)="recoverDraft(draft)"
            (discard)="discardDraft(draft)"
          />
        }
        @if (draftNotice) {
          <p class="product-form-dialog__draft-notice" role="status">{{ draftNotice }}</p>
        }
        @for (key of [formVersion]; track key) {
          <app-product-form
            [product]="product"
            [preset]="draft ? null : preset"
            [draft]="draft"
            [loading]="loading"
            [error]="error"
            [layout]="layout"
            [hideFooter]="true"
            (save)="save($event)"
            (comboRequested)="comboRequested.emit($event)"
            (cancel)="cancel()"
          />
        }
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
      @if (offer; as draft) {
        <app-draft-banner
          [title]="offerTitle(draft)"
          [notes]="offerNotes(draft)"
          [busy]="recovering"
          (recover)="recoverDraft(draft)"
          (discard)="discardDraft(draft)"
        />
      }
      @if (draftNotice) {
        <p class="product-form-dialog__draft-notice" role="status">{{ draftNotice }}</p>
      }
      @for (key of [formVersion]; track key) {
        <app-product-form
          [layout]="layout"
          [product]="product"
          [preset]="draft ? null : preset"
          [draft]="draft"
          [loading]="loading"
          [error]="error"
          (save)="save($event)"
          (comboRequested)="comboRequested.emit($event)"
          (cancel)="cancel()"
        />
      }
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
      .product-form-dialog__draft-notice {
        margin: 16px 16px 0;
        font-size: 14px;
        color: #8a4b00;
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
export class ProductEditorComponent implements OnInit, OnDestroy {
  private readonly productsService = inject(ProductsService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly breakpoint = inject(BreakpointService);
  private readonly pricingStore = inject(ProductFormPricingFacade);
  private readonly drafts = inject(FormDraftService);
  private readonly store = inject(Store);
  private readonly zone = inject(NgZone);
  private readonly suppliesState = this.store.selectSignal(selectSuppliesState);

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

  /** Borrador que se ofrece recuperar (§33). */
  offer: FormDraft<ProductDraft> | null = null;
  private offers: FormDraft<ProductDraft>[] = [];
  /** El que se recuperó; arma el formulario de nuevo con esos datos. */
  draft: ProductDraft | null = null;
  formVersion = 0;
  draftNotice = '';
  recovering = false;
  private draftId = this.drafts.newId();
  private draftTimer: ReturnType<typeof setInterval> | null = null;
  private releaseDraft: (() => void) | null = null;
  private lastDraft = '';
  private offersRetry: ReturnType<typeof setTimeout> | null = null;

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
    this.startDraftTimer();
    if (!this.preset) void this.loadOffers();
  }

  /**
   * Salir por la app es haber guardado o confirmado «Descartar cambios». Recargar,
   * cerrar o un corte no pasan por acá: ahí el borrador queda.
   */
  ngOnDestroy(): void {
    if (this.offersRetry !== null) clearTimeout(this.offersRetry);
    this.endDraft();
  }

  @HostListener('window:pagehide')
  @HostListener('document:visibilitychange')
  onPageHidden(): void {
    this.saveDraft();
  }

  offerTitle(draft: FormDraft<ProductDraft>): string {
    const what = this.product ? 'cambios sin guardar en' : 'un producto sin terminar:';
    return `Tenés ${what} «${draft.title}», ${draftTime(draft.savedAt)}`;
  }

  offerNotes(draft: FormDraft<ProductDraft>): string[] {
    const notes: string[] = [];
    if (
      this.product &&
      draft.data.productUpdatedAt !== this.product.updatedAt
    ) {
      notes.push(
        'El producto cambió después. Al recuperar se cambia solo lo que habías tocado: revisalo antes de guardar.',
      );
    }
    if (draft.data.pendingPhotos) {
      notes.push('Las fotos que no se habían subido hay que elegirlas de nuevo.');
    }
    return notes;
  }

  async recoverDraft(offer: FormDraft<ProductDraft>): Promise<void> {
    if (this.recovering) return;
    this.recovering = true;
    try {
      if (this.hasUnsavedChanges() && !(await this.confirmReplace())) return;
      const supplies = await this.loadedSupplies();
      const { draft, missing } = supplies
        ? dropMissingSupplies(offer.data, supplies)
        : { draft: offer.data, missing: [] };
      this.endDraft();
      this.draftId = offer.id;
      this.releaseDraft = this.drafts.hold(offer.id);
      this.draft = draft;
      this.formVersion++;
      this.offers = [];
      this.offer = null;
      this.draftNotice = missing.length
        ? `Ya no existe en Insumos: ${missing.join(', ')}. Elegí otro en su lugar.`
        : '';
      this.startDraftTimer();
    } finally {
      this.recovering = false;
      this.cdr.markForCheck();
    }
  }

  discardDraft(offer: FormDraft<ProductDraft>): void {
    this.drafts.remove(offer.id);
    this.offers = this.offers.filter((item) => item.id !== offer.id);
    this.offer = this.offers[0] ?? null;
  }

  private async loadOffers(retry = true): Promise<void> {
    const offers = await this.drafts.list<ProductDraft>(
      DRAFT_FORM,
      this.draftTarget,
    );
    // Mientras buscaba se cerró o se recuperó uno: ya no corresponde ofrecer.
    if (this.draftTimer === null || this.draft) return;
    this.offers = offers.filter((item) => item.id !== this.draftId);
    this.offer = this.offers[0] ?? null;
    if (!this.offer && retry) {
      this.zone.runOutsideAngular(() => {
        this.offersRetry = setTimeout(
          () => this.zone.run(() => void this.loadOffers(false)),
          OFFERS_RETRY_MS,
        );
      });
    }
    this.cdr.markForCheck();
  }

  private confirmReplace(): Promise<boolean> {
    return firstValueFrom(
      this.formDialogs.openConfirm({
        title: 'Recuperar borrador',
        message:
          'Lo que cargaste ahora se reemplaza por lo del borrador. ¿Recuperarlo igual?',
        confirmLabel: 'Recuperar',
        cancelLabel: 'Seguir con lo de ahora',
      }),
      { defaultValue: false },
    );
  }

  /** Insumos de hoy, o null si no cargan: ahí no se puede saber cuáles faltan. */
  private loadedSupplies(): Promise<Supply[] | null> {
    return firstValueFrom(
      this.store.select(selectSuppliesState).pipe(
        filter((state) => state.loaded),
        take(1),
        map((state) => suppliesAdapter.getSelectors().selectAll(state.items)),
        timeout(5_000),
        catchError(() => of(null)),
      ),
    );
  }

  private get draftTarget(): string {
    return this.product?.id ?? NEW_PRODUCT;
  }

  private startDraftTimer(): void {
    // Por tiempo y no por eventos: hay campos que cambian sin avisar. Fuera de
    // Angular, para no redibujar la pantalla cada segundo.
    this.zone.runOutsideAngular(() => {
      this.draftTimer = setInterval(() => this.saveDraft(), DRAFT_INTERVAL_MS);
    });
  }

  private saveDraft(): void {
    if (this.draftTimer === null || !this.form) return;
    const supplies = suppliesAdapter
      .getSelectors()
      .selectAll(this.suppliesState().items);
    const data = this.form.draftData(supplies);
    const text = data ? JSON.stringify(data) : '';
    if (text === this.lastDraft) return;
    this.lastDraft = text;
    if (!data) {
      this.drafts.remove(this.draftId);
      return;
    }
    this.releaseDraft ??= this.drafts.hold(this.draftId);
    this.drafts.save({
      id: this.draftId,
      form: DRAFT_FORM,
      target: this.draftTarget,
      title: this.form.currentProductName.trim() || 'sin nombre',
      data,
    });
  }

  /** Deja de guardar y borra el borrador de esta ventana. */
  private endDraft(): void {
    if (this.draftTimer !== null) clearInterval(this.draftTimer);
    this.draftTimer = null;
    this.drafts.remove(this.draftId);
    this.releaseDraft?.();
    this.releaseDraft = null;
    this.lastDraft = '';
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
        this.endDraft();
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

/** «hoy 18:40», «ayer 9:05» o «31/12 18:40». */
function draftTime(savedAt: string, now = new Date()): string {
  const date = new Date(savedAt);
  const time = date.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return `hoy ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `ayer ${time}`;
  return `${date.getDate()}/${date.getMonth() + 1} ${time}`;
}
