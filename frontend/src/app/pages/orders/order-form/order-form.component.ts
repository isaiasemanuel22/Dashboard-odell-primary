import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnInit,
  Output,
  QueryList,
  SimpleChanges,
  ViewChildren,
  DestroyRef,
  inject,
} from '@angular/core';
import { scrollToField } from '../../../shared/utils/form-missing.util';
import {
  isSupplyOrderLine,
  isThirdPartyService,
} from '../../../shared/utils/service-type.util';
import { defaultPaymentFee } from '../../../shared/utils/payment-fee.util';
import {
  MissingSummaryComponent,
  MissingSummaryItem,
} from '../../../components/missing-summary/missing-summary.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CreateOrderPayload,
  CreateOrderPaymentPayload,
  CostBreakdown,
  CreateQuotePayload,
  Customer,
  CustomerType,
  FdmFilamentLine,
  FilamentType,
  ProductType,
  Supply,
  GeneralSettings,
  ImpresoWithCost,
  CurrentUserResponse,
  Order,
  OrderItemPayload,
  OrderLineDraft,
  PaymentMethod,
  ProductAttachment,
  PriceType,
  Product,
  Quote,
  QuoteStatus,
  SalesChannel,
  ServiceProfitMargins,
  ServiceType,
  TreasuryAccount,
  WholesaleDiscountSettings,
} from '../../../core/models';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { SettingsService, SuppliesService } from '../../../core/services/settings.service';
import { UserAccessService } from '../../../core/services/user-access.service';
import { ImpresosService } from '../../../core/services/impresos.service';
import {
  ProductCostCalculationService,
} from '../../../core/services/product-cost-calculation.service';
import {
  DbFormComponent,
  DbFormErrorComponent,
  DbFormFooterComponent,
  DbFormGridFullComponent,
  DbTextareaComponent,
  DbRichTextEditorComponent,
  DbButtonComponent,
} from '@general-components';
import { FormDialogService } from '../../../modals/public-api';
import { quoteValidUntilLong } from '../../../shared/utils/quote-validity.util';
import {
  detectLossSale,
  LossSaleItemInput,
  lossSaleSignature,
} from '../../../shared/utils/loss-sale.util';
import {
  buildOrderItems,
  calculateLinePriceTotal,
  deriveOrderServices,
  isLineBillable,
  createEmptyLine,
  createSupplyLine,
  createThirdPartyLine,
  ensureLineUiId,
  DUE_DATE_AFTER_TODAY_MESSAGE,
  defaultDueDate,
  isDesignService,
  isDueDateAfterToday,
  minimumDueDate,
  isGraphicDesignService,
  isLineBlank,
  isLineValid,
  lineFromOrderItem,
  lineMissingReasons as buildLineMissingReasons,
  orderLinesFromSaleCart,
  orderLineStockHint,
  orderPaidAmount,
  ORDER_DESCRIPTION_MAX_LENGTH,
  serviceTypeOptions,
  toDateInputValue,
  toOrderDueDate,
} from '../../../shared/utils/order.helpers';
import { formatCurrencyArs } from '../../../shared/utils/currency-ars.util';
import {
  applyLinePercent,
  applyLineTotal,
  DocumentProfitSummary,
  documentProfitSummary,
  isLinePercentEditable,
  LineProfitInput,
} from '../../../shared/utils/line-profit.util';
import {
  toLineProfitInput,
  writeLineProfitToLine,
} from './order-form-line-profit.util';
import type { OrderSummaryRow } from './order-form-order-summary/order-form-order-summary.component';
import {
  calculateOrderLinesCost,
  resolveProductUnitCost,
} from '../../../shared/utils/product.helpers';
import {
  normalizeProfitMargins,
  priceFromCostAndMargin,
  getMarginForService,
} from '../../../shared/utils/pricing.util';
import { serviceTypeLabel } from '../../../shared/constants/labels';
import { DEPOSIT_FACTOR } from '../../../shared/utils/quote-document.util';
import {
  normalizeEstampadoPrints,
  normalizeEstampadoSupplies,
  printQuantity,
  resolvePrintDimensions,
  totalEstampadoPressMinutes,
} from '../../../shared/utils/estampado.helpers';
import {
  calculateMachineOverhead,
} from '../../../shared/utils/machine-profile.util';
import { plainTextFromHtml, hasRichTextContent, sanitizeRichTextHtml } from '../../../shared/utils/rich-text.util';
import { MediaUploadService } from '../../../core/services/media-upload.service';
import { DbFileUploadFn } from '../../../components/dashboard-form/db-file-upload/db-file-upload.types';
import { createProductAttachmentId } from '../../../shared/utils/product-attachment.helpers';
import { firstValueFrom } from 'rxjs';
import {
  DocumentAttachmentsComponent,
  MAX_DOCUMENT_ATTACHMENTS,
} from '../../../components/document-attachments/document-attachments.component';
import {
  DiscountMode,
  DISCOUNT_PERCENT_MAX,
  calculateDiscountValue,
  calculateTotalWithDiscount,
  clampDiscountAmount,
  clampDiscountPercent,
  discountAmountClampMessage,
  discountModeFromValues,
  discountPayloadFromMode,
  discountPercentClampMessage,
} from '../../../shared/utils/discount.util';
import {
  DbSegmentOption,
  DbSelectOption,
} from '@general-components';
import {
  resolveLinePrintUnitPrice,
  syncDesignPrintPricing,
} from '../../../shared/utils/design-print.util';
import {
  labelsToSelectOptions,
  paperTypeOptions,
} from '../../../shared/utils/select-options';
import {
  normalizeWholesaleDiscount,
  wholesalePriceFromList,
} from '../../../shared/utils/wholesale-example.util';
import {
  isWholesaleMarginBelowArea,
  lineListSubtotal,
  lineListUnitPrice,
  linePreviewSubtotal,
  linePreviewUnitPrice,
  meetsWholesaleMinimum,
  wholesaleAppliesToService,
  wholesaleMarginPercentOnCost,
  wouldApplyWholesale,
} from '../../../shared/utils/order-wholesale-preview.util';
import { defaultAccountForMethod } from '../../../shared/utils/treasury-account.util';
import {
  PAYMENT_METHOD_LABELS,
  SALES_CHANNEL_LABELS,
  TREASURY_ACCOUNT_LABELS,
} from '../../../shared/utils/v1-labels.util';
import {
  applyProductSpecsToFdmLine,
  impresion3DMargin,
  isFdmQuoteConfigured,
  isImpresion3DLine,
  lineHasCatalogSupplies,
  isResinQuoteConfigured,
  isResinQuoteLine,
  syncFdmQuotePricing,
} from '../../../shared/utils/order-fdm-quote.util';
import {
  estampadoMargin,
  hydrateEstampadoQuoteSpecs,
  isEstampadoLine,
  isEstampadoQuoteConfigured,
  syncEstampadoQuotePricing,
} from '../../../shared/utils/order-estampado-quote.util';
import {
  createEmptyFdmFilamentLine,
  normalizeFdmFilaments,
} from '../../../shared/utils/fdm.helpers';
import { lineFromQuoteItem } from '../../../shared/utils/quote.helpers';
import {
  resolveOrderQuoteCureMinutes,
  resolveOrderQuoteWashMinutes,
} from '../../../components/order-quote-composition.util';
import { OrderFormLineComponent } from './linea/order-form-line.component';
import { OrderFormPartyComponent } from './order-form-party/order-form-party.component';
import { OrderFormOrderSummaryComponent } from './order-form-order-summary/order-form-order-summary.component';
import type { WholesaleMinimumNotice } from './order-form-party/order-form-party.component';
import {
  MobileDockAction,
  MobileDockComponent,
} from '../../../components/mobile-dock/mobile-dock.component';
import { MobileFormStepComponent } from '../../../components/mobile-form-step/mobile-form-step.component';
import { shortId, sortAndDisambiguateOptions } from '../../../shared/utils/search-text.util';
import { productSalePrice } from '../../../shared/utils/product-discount.util';

export type OrderFormVariant = 'order' | 'quote';

export type OrderFormSavePayload = CreateOrderPayload | CreateQuotePayload;

@Component({
  selector: 'app-order-form',
  standalone: true,
  imports: [
    DocumentAttachmentsComponent,
    FormsModule,
    RouterLink,
    DbFormComponent,
    DbFormGridFullComponent,
    DbTextareaComponent,
    DbRichTextEditorComponent,
    DbFormErrorComponent,
    DbFormFooterComponent,
    DbButtonComponent,
    OrderFormLineComponent,
    OrderFormPartyComponent,
    OrderFormOrderSummaryComponent,
    MobileDockComponent,
    MobileFormStepComponent,
    MissingSummaryComponent,
  ],
  templateUrl: './order-form.component.html',
  styleUrl: './order-form.component.scss',
})
export class OrderFormComponent implements OnChanges, OnInit {
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChildren(OrderFormLineComponent)
  private lineComponents?: QueryList<OrderFormLineComponent>;
  private readonly breakpoint = inject(BreakpointService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly mediaUpload = inject(MediaUploadService);
  private readonly settingsService = inject(SettingsService);
  private readonly impresosService = inject(ImpresosService);
  private readonly costCalculator = inject(ProductCostCalculationService);
  private readonly suppliesService = inject(SuppliesService);
  private readonly userAccess = inject(UserAccessService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly paperTypeOptions = paperTypeOptions();
  readonly PriceType = PriceType;
  readonly PaymentMethod = PaymentMethod;

  readonly uploadDescriptionImage: DbFileUploadFn = (file) =>
    firstValueFrom(this.mediaUpload.uploadProductImage(file));

  @Input() order: Order | null = null;
  @Input() quote: Quote | null = null;
  @Input() variant: OrderFormVariant = 'order';
  @Input() customers: Customer[] = [];
  @Input() products: Product[] = [];
  @Input() presetCustomerId = '';
  @Input() presetCartLines: Array<{
    productId: string;
    quantity: number;
    unitPrice: number;
  }> = [];
  /** Precarga líneas y descuento al crear un pedido desde un presupuesto. */
  @Input() presetQuote: Quote | null = null;
  @Input() loading = false;
  @Input() error = '';
  @Output() save = new EventEmitter<OrderFormSavePayload>();
  @Output() cancel = new EventEmitter<void>();
  @Output() customerCreated = new EventEmitter<Customer>();
  /** El dialog refresca título/subtítulo (mayorista / revendedor). */
  @Output() uiMetaChange = new EventEmitter<void>();

  customerId = '';
  dueDate = defaultDueDate();
  description = '';
  attachments: ProductAttachment[] = [];
  /** .3mf subiéndose a Adjuntos: no se guarda hasta que termine. */
  private pending3mfUploads = 0;

  /** Guarda en Adjuntos el .3mf cargado en una línea (§30.1); devuelve el aviso si no pudo. */
  readonly attach3mf = async (file: File): Promise<string | null> => {
    this.userEdited = true;
    const repeated = this.attachments.some(
      (item) => item.name === file.name && item.size === file.size,
    );
    if (repeated) return null;
    const full = `El archivo no quedó en Adjuntos: ya hay ${MAX_DOCUMENT_ATTACHMENTS}.`;
    if (this.attachments.length >= MAX_DOCUMENT_ATTACHMENTS) return full;
    this.pending3mfUploads++;
    this.cdr.markForCheck();
    try {
      const meta = await firstValueFrom(
        this.mediaUpload.uploadDocumentAttachment(
          file,
          this.isQuoteForm ? 'quotes' : 'orders',
        ),
      );
      if (this.attachments.length >= MAX_DOCUMENT_ATTACHMENTS) return full;
      this.attachments = [
        ...this.attachments,
        { id: createProductAttachmentId(), ...meta },
      ];
      return null;
    } catch {
      return 'El archivo no se pudo guardar en Adjuntos. Probá agregarlo desde ahí.';
    } finally {
      this.pending3mfUploads--;
      this.cdr.markForCheck();
    }
  };
  notes = '';
  lines: OrderLineDraft[] = [createEmptyLine(ServiceType.IMPRESION_3D)];
  discountMode: DiscountMode = 'none';
  discountPercent = 0;
  discountAmount = 0;
  /** Q3: aviso cuando el clamp ajustó el valor ingresado. */
  discountClampHint = '';
  /** null hasta que carguen Ajustes reales; no usar defaults inventados en hints. */
  profitMargins: ServiceProfitMargins | null = null;
  generalSettings: GeneralSettings | null = null;
  wholesaleDiscount: WholesaleDiscountSettings = normalizeWholesaleDiscount(null);
  impresos: ImpresoWithCost[] = [];
  supplies: Supply[] = [];
  readonly depositPercent = Math.round(DEPOSIT_FACTOR * 100);

  priceType: PriceType = PriceType.LISTA;
  salesChannel: SalesChannel | null = null;
  /** uid de Firebase del responsable. Solo pedidos. */
  responsibleUserId = '';
  responsibleOptions: DbSelectOption[] = [];
  responsibleError = '';
  private sessionFirebaseUid = '';
  private responsibleManual = false;
  /** El usuario eligió tipo de precio a mano; no pisar al cambiar cliente. */
  private priceTypeManual = false;

  /** Seña solo en alta de pedido. */
  depositAmountInput: number | null = null;
  depositMethod: PaymentMethod = PaymentMethod.EFECTIVO;
  depositAccount: TreasuryAccount = defaultAccountForMethod(PaymentMethod.EFECTIVO);
  depositFeeInput: number | null = null;
  private depositFeeTouched = false;

  /**
   * Mobile «DETALLES»: plegado si descripción y notas están vacías.
   * En desktop los campos se muestran siempre (CSS).
   */
  detailsExpanded = false;

  readonly serviceTypeOptions = serviceTypeOptions();
  readonly discountModeOptions: DbSelectOption[] = [
    { value: 'none', label: 'Sin descuento' },
    { value: 'percent', label: 'Porcentaje (%)' },
    { value: 'amount', label: 'Monto fijo ($)' },
  ];
  readonly descriptionMaxLength = ORDER_DESCRIPTION_MAX_LENGTH;
  readonly ServiceType = ServiceType;
  readonly isDesignService = isDesignService;
  readonly isGraphicDesignService = isGraphicDesignService;
  readonly isImpresion3DLine = isImpresion3DLine;
  readonly isEstampadoLine = isEstampadoLine;

  get isQuoteForm(): boolean {
    return this.variant === 'quote';
  }

  get quotedAtLabel(): string {
    const source = this.quote?.quotedAt ?? new Date().toISOString();
    return new Date(source).toLocaleDateString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  get quoteValidityLabel(): string {
    return quoteValidUntilLong(this.quote?.quotedAt);
  }

  get linesHint(): string {
    if (this.isQuoteForm) {
      const count = this.lines.length;
      const noun = count === 1 ? 'línea' : 'líneas';
      return `${count} ${noun} · una por servicio`;
    }
    return this.orderLinesCountLabel;
  }

  get submitLabel(): string {
    if (this.loading) return 'Guardando...';
    if (this.isQuoteForm && this.isEditingQuoteDraft) {
      return 'Guardar y marcar enviado';
    }
    if (this.isEditing) return 'Guardar cambios';
    if (this.presetQuote) return 'Generar pedido';
    return this.isQuoteForm ? 'Crear presupuesto' : 'Crear pedido';
  }

  /** Presupuesto que ya existe y sigue en Borrador. */
  get isEditingQuoteDraft(): boolean {
    return (
      this.isQuoteForm &&
      this.quote !== null &&
      this.quote.status === QuoteStatus.BORRADOR
    );
  }

  /**
   * Editar un presupuesto Enviado: «Guardar cambios» conserva su estado
   * (nunca lo pasa a Borrador ni lo reenvía).
   */
  get keepsQuoteStatus(): boolean {
    return (
      this.isQuoteForm &&
      this.quote !== null &&
      this.quote.status !== QuoteStatus.BORRADOR
    );
  }

  /** Etiqueta de la acción secundaria (guardar sin cambiar de estado). */
  get quoteSaveKeepLabel(): string {
    return this.isEditingQuoteDraft ? 'Guardar' : 'Guardar borrador';
  }

  /** Dock mobile: mismo submit + total ya calculado. */
  get submitLabelMobile(): string {
    if (this.loading) return 'Guardando...';
    if (this.isQuoteForm) {
      if (this.isEditingQuoteDraft) return 'Guardar y marcar enviado';
      if (this.isEditing) return 'Guardar cambios';
      return 'Crear y enviar';
    }
    const totalLabel = this.money(this.total);
    if (this.isEditing) return `Guardar cambios · ${totalLabel}`;
    if (this.presetQuote) return `Generar pedido · ${totalLabel}`;
    return `Crear pedido · ${totalLabel}`;
  }

  get mobileDockActions(): MobileDockAction[] {
    const asDraft = false;
    return [
      {
        id: 'submit',
        label: this.submitLabelMobile,
        kind: 'primary',
        disabled: this.loading || !this.canSubmit(asDraft),
      },
    ];
  }

  onMobileDockAction(id: string): void {
    if (id === 'submit') {
      this.onSubmit(false);
    }
  }

  /**
   * Faltantes del submit principal (pedido, o presupuesto «Crear y enviar»).
   * Vacío ⇒ se puede guardar. Borrador de presupuesto no usa esta lista.
   */
  get submitMissing(): string[] {
    if (this.isQuoteForm) {
      return this.quoteSubmitMissing(false);
    }
    const missing: string[] = [];
    if (this.pending3mfUploads) missing.push('que termine de subir el .3mf');

    if (!this.customerId.trim()) missing.push('cliente');
    if (!this.responsibleUserId.trim()) missing.push('responsable');
    if (!this.dueDate) {
      missing.push('fecha de entrega');
    } else if (this.dueDateError) {
      // Un pedido atrasado se edita eligiendo una nueva fecha (decisión 2026-11-02).
      missing.push(
        this.isEditing
          ? 'nueva fecha de entrega (la actual ya pasó)'
          : 'fecha de entrega válida',
      );
    }

    const relevant = this.lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => !isLineBlank(line));

    if (!relevant.length) {
      missing.push(...this.noLineMissing());
    } else {
      for (const { line, index } of relevant) {
        if (isLineValid(line)) continue;
        missing.push(...this.lineMissingReasons(line, index + 1));
      }
    }
    missing.push(...this.blankLinesMissing(relevant.length > 0));

    const paid = this.order ? orderPaidAmount(this.order) : 0;
    if (
      this.order &&
      paid > 0 &&
      Math.round(this.total * 100) !== Math.round(this.order.total * 100) &&
      Math.round(this.total * 100) < Math.round(paid * 100)
    ) {
      missing.push(
        `un total que no sea menor a lo ya cobrado (${formatCurrencyArs(paid)})`,
      );
    }

    if (
      this.showDepositBlock &&
      Math.round(Number(this.depositAmountValue) || 0) > this.total
    ) {
      missing.push(
        `una seña que no supere el total (${formatCurrencyArs(this.total)})`,
      );
    }

    if (
      plainTextFromHtml(this.description).length > this.descriptionMaxLength
    ) {
      missing.push('descripción más corta');
    }

    return missing;
  }

  /**
   * Líneas agregadas y vacías: hay que completarlas o quitarlas. Si todas están
   * vacías, la primera ya se indica en `noLineMissing`.
   */
  private blankLinesMissing(hasFilledLines: boolean): string[] {
    const missing: string[] = [];
    this.lines.forEach((line, index) => {
      if (!isLineBlank(line)) return;
      if (!hasFilledLines && index === 0) return;
      if (isSupplyOrderLine(line.serviceType)) {
        missing.push(`insumo de la línea ${index + 1}`);
      } else {
        missing.push(`línea ${index + 1} vacía: completala o quitala`);
      }
    });
    return missing;
  }

  /** Sin líneas cargadas, o solo líneas vacías (se indica qué falta en la primera). */
  private noLineMissing(): string[] {
    if (!this.lines.length) return ['agregar al menos una línea'];
    const reasons = this.lineMissingReasons(this.lines[0], 1);
    return reasons.length ? reasons : ['completar al menos una línea'];
  }

  /** Mismas reglas que `canSubmit` del presupuesto. */
  private quoteSubmitMissing(asDraft: boolean): string[] {
    // Un presupuesto Enviado conserva su estado: se valida completo.
    if (this.keepsQuoteStatus) asDraft = false;
    const missing: string[] = [];
    if (this.pending3mfUploads) missing.push('que termine de subir el .3mf');
    const relevant = this.lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => !isLineBlank(line));

    if (!relevant.length) {
      // Un borrador puede guardarse sin líneas; Enviado exige al menos una.
      if (!asDraft) missing.push(...this.noLineMissing());
    } else if (!asDraft) {
      // El borrador se guarda incompleto: valida recién al enviar.
      for (const { line, index } of relevant) {
        if (isLineValid(line)) continue;
        missing.push(...this.lineMissingReasons(line, index + 1));
      }
    }
    if (!asDraft) missing.push(...this.blankLinesMissing(relevant.length > 0));

    if (
      plainTextFromHtml(this.description).length > this.descriptionMaxLength
    ) {
      missing.push('descripción más corta');
    }

    if (asDraft) {
      // Evita borradores vacíos de $0: hace falta una línea completa o una descripción.
      if (
        !this.lines.some((line) => isLineValid(line)) &&
        !hasRichTextContent(this.description)
      ) {
        missing.push('una línea completa o una descripción');
      }
    } else if (!this.customerId.trim()) {
      missing.push('cliente');
    }

    return missing;
  }

  /** Evita renderizar el aviso del pie de escritorio y el del dock a la vez. */
  get isMobileView(): boolean {
    return this.breakpoint.isMobile();
  }

  /** Faltantes del pie como ítems con destino (cada uno lleva a su campo). */
  get footerMissingItems(): MissingSummaryItem[] {
    const labels = this.isQuoteForm
      ? this.quoteSubmitMissing(false)
      : this.submitMissing;
    return labels.map((label) => ({ label, key: this.missingKey(label) }));
  }

  /** Presupuesto: si el borrador ya se puede guardar, lo aclara. */
  get footerMissingPrefix(): string {
    if (!this.isQuoteForm) return '';
    return this.quoteSubmitMissing(true).length === 0
      ? 'Para crear el presupuesto falta:'
      : '';
  }

  get footerMissingSuffix(): string {
    if (!this.isQuoteForm) return '';
    return this.quoteSubmitMissing(true).length === 0
      ? 'Podés guardarlo como borrador.'
      : '';
  }

  private missingKey(label: string): string {
    const line = /línea (\d+)/.exec(label);
    if (line) {
      const field = this.lineFieldFor(label);
      return `line:${Number(line[1]) - 1}${field ? `:${field}` : ''}`;
    }
    if (label.startsWith('cliente')) return 'customer';
    if (label.startsWith('responsable')) return 'responsible';
    if (label.includes('fecha de entrega')) return 'dueDate';
    if (label.startsWith('descripción')) return 'description';
    if (label.startsWith('una seña')) return 'deposit';
    if (label.includes('línea')) return 'line:0';
    if (label.startsWith('un total')) return 'lines';
    return 'lines';
  }

  /**
   * Dentro de una composición, el input exacto que falta: gramos o ml (primer
   * vacío) y medida del impreso (primer ancho/largo vacío).
   */
  private preciseInput(host: HTMLElement, field: string): HTMLElement | null {
    const selectors: Record<string, string[]> = {
      grams: [
        '[data-control="grams"] input, input[data-control="grams"]',
        '[name^="resin-ml-"] input, input[name^="resin-ml-"]',
      ],
      composition: [
        '[data-control="widthCm"] input, input[data-control="widthCm"]',
        '[data-control="lengthCm"] input, input[data-control="lengthCm"]',
      ],
    };
    const list = selectors[field];
    if (!list) return null;
    const inputs = list.flatMap((selector) =>
      Array.from(host.querySelectorAll<HTMLInputElement>(selector)),
    );
    const visible = inputs.filter((el) => el.getClientRects().length > 0);
    const pool = visible.length ? visible : inputs;
    return (
      pool.find((el) => !(Number(el.value) > 0)) ?? pool[0] ?? null
    );
  }

  /** Campo de la línea (atributo data-field) que corresponde a un faltante. */
  private lineFieldFor(label: string): string {
    const map: Array<[string, string]> = [
      ['cantidad', 'quantity'],
      ['concepto', 'concept'],
      ['precio', 'price'],
      ['insumo', 'supply'],
      ['nombre', 'name'],
      ['impresión', 'print'],
      ['gramos', 'grams'],
      ['composición', 'composition'],
      ['producto', 'product'],
    ];
    return map.find(([prefix]) => label.startsWith(prefix))?.[1] ?? '';
  }

  /** Lleva la vista al campo que falta y lo enfoca (abre la línea si hace falta). */
  goToMissing(item: MissingSummaryItem): void {
    const root = this.hostRef.nativeElement;
    const selectors: Record<string, string> = {
      customer: '.quote-customer-field db-autocomplete',
      responsible: '.quote-responsible-field db-select',
      dueDate: '.quote-date-field input',
      description: 'db-rich-text-editor',
      deposit: 'input[name="depositAmount"]',
    };
    if (item.key.startsWith('line:') || item.key === 'lines') {
      const [, rawIndex, field] = item.key.split(':');
      const index = Number(rawIndex) || 0;
      const component = this.lineComponents?.get(index);
      if (!component) return;
      component.expand();
      const host = component.hostElement;
      let target: HTMLElement | null = null;
      if (field) {
        // Hay una versión desktop y una mobile del campo: va a la visible.
        const candidates = Array.from(
          host.querySelectorAll<HTMLElement>(`[data-field="${field}"]`),
        );
        target =
          candidates.find((el) => el.getClientRects().length > 0) ??
          candidates[0] ??
          null;
        target = this.preciseInput(host, field) ?? target;
      }
      target ??= host;
      scrollToField(root, target, { highlight: target === host });
      return;
    }
    const editable =
      item.key === 'description'
        ? root.querySelector<HTMLElement>(
            'db-rich-text-editor [contenteditable="true"]',
          )
        : null;
    scrollToField(root, editable ?? selectors[item.key] ?? null, {
      highlight: true,
    });
  }

  get submitMissingLabel(): string {
    const items = this.submitMissing;
    if (!items.length) return '';
    return `Falta: ${items.join(', ')}`;
  }

  get isEditing(): boolean {
    if (this.isQuoteForm) return this.quote !== null;
    return this.order !== null;
  }

  get customerOptions() {
    return sortAndDisambiguateOptions(
      this.customers.map((c) => ({
        value: c.id,
        label:
          c.company && c.company.trim() !== c.name.trim()
            ? `${c.name} - ${c.company}`
            : c.name,
        id: c.id,
        searchText: c.phone ?? '',
      })),
      (o) => shortId(o.id),
    ).map(({ value, label, searchText }) => ({ value, label, searchText }));
  }

  get selectedCustomer(): Customer | undefined {
    return this.customers.find((c) => c.id === this.customerId);
  }

  get isResellerCustomer(): boolean {
    return this.selectedCustomer?.type === CustomerType.REVENDEDOR;
  }

  get resellerPillLabel(): string {
    if (!this.isResellerCustomer) return '';
    const percent = this.wholesaleDiscount.percent;
    return `Revendedor · −${percent}%`;
  }

  /** Error junto al campo: el guardado falla o falta elegir responsable. */
  get responsibleFieldError(): string {
    if (this.responsibleError) return this.responsibleError;
    if (
      !this.isQuoteForm &&
      (this.submitAttempted || this.responsibleManual) &&
      !this.responsibleUserId.trim() &&
      this.responsibleOptions.length > 0
    ) {
      return 'Elegí un responsable';
    }
    return '';
  }

  get responsibleSelectOptions(): DbSelectOption[] {
    if (
      this.responsibleUserId &&
      !this.responsibleOptions.some(
        (option) => option.value === this.responsibleUserId,
      )
    ) {
      return [
        { value: this.responsibleUserId, label: 'Responsable guardado' },
        ...this.responsibleOptions,
      ];
    }
    return this.responsibleOptions;
  }

  get salesChannelOptions(): DbSelectOption[] {
    return [
      { value: '', label: 'Sin canal' },
      ...labelsToSelectOptions(SALES_CHANNEL_LABELS),
    ];
  }

  get priceTypeOptions(): DbSegmentOption<PriceType>[] {
    const percent = this.wholesaleDiscount.percent;
    const shortfall = this.wholesaleShortfall;
    const base = percent > 0 ? `Mayorista −${percent}%` : 'Mayorista';
    return [
      { value: PriceType.LISTA, label: 'Lista' },
      {
        value: PriceType.MAYORISTA,
        label:
          shortfall > 0
            ? `${base} · no disponible (faltan ${this.money(shortfall)})`
            : base,
      },
    ];
  }

  /** Monto que falta (a precio de lista) para llegar al mínimo mayorista; 0 si aplica o no hay mínimo. */
  get wholesaleShortfall(): number {
    if (this.priceType !== PriceType.MAYORISTA) return 0;
    const minimum = this.selectedCustomer?.wholesaleMinimum;
    if (minimum == null || !Number.isFinite(Number(minimum))) return 0;
    const hasPricedLine = this.lines.some(
      (line) => !isLineBlank(line) && lineListUnitPrice(line) > 0,
    );
    if (!hasPricedLine) return 0;
    if (meetsWholesaleMinimum(this.listSubtotal, Number(minimum))) return 0;
    return Math.max(0, Math.ceil(Number(minimum) - this.listSubtotal));
  }

  /** Lo marcado en pantalla: «Mayorista» no se muestra activo si no se aplica. */
  get priceTypeDisplay(): PriceType {
    return this.wholesaleShortfall > 0 ? PriceType.LISTA : this.priceType;
  }

  get depositMethodOptions(): DbSegmentOption<PaymentMethod>[] {
    return labelsToSelectOptions(PAYMENT_METHOD_LABELS);
  }

  get depositAccountOptions(): DbSelectOption[] {
    return labelsToSelectOptions(TREASURY_ACCOUNT_LABELS);
  }

  get dueDateBusinessDaysHint(): string {
    if (!this.dueDate) return '';
    const days = this.countCalendarDaysFromToday(this.dueDate);
    if (days <= 0) return '';
    const noun = days === 1 ? 'día' : 'días';
    return `${days} ${noun} desde hoy`;
  }

  get orderLinesCountLabel(): string {
    const count = this.lines.length;
    const noun = count === 1 ? 'línea' : 'líneas';
    const taskNoun = count === 1 ? 'tarea' : 'tareas';
    return `${count} ${noun} - se van a crear ${count} ${taskNoun} en la cola`;
  }

  get subtotalLinesLabel(): string {
    const count = this.billableLines.length || this.lines.length;
    const noun = count === 1 ? 'línea' : 'líneas';
    return `Subtotal - ${count} ${noun}`;
  }

  get validLines(): OrderLineDraft[] {
    return this.lines.filter((line) => isLineValid(line));
  }

  get billableLines(): OrderLineDraft[] {
    return this.lines.filter((line) => isLineBillable(line));
  }

  /** Subtotal a precio de lista (líneas del form editan lista). */
  get listSubtotal(): number {
    return this.billableLines.reduce(
      (sum, line) => sum + lineListSubtotal(line),
      0,
    );
  }

  get subtotal(): number {
    return this.chargedSubtotal;
  }

  get wholesaleAppliedPreview(): boolean {
    return wouldApplyWholesale({
      priceType: this.priceType,
      listSubtotal: this.listSubtotal,
      customerMinimum: this.selectedCustomer?.wholesaleMinimum,
      settings: this.wholesaleDiscount,
    });
  }

  /** Monto de productos elegibles al descuento mayorista (a lista). */
  get wholesaleProductsBase(): number {
    if (!this.wholesaleAppliedPreview) return 0;
    return this.billableLines.reduce((sum, line) => {
      if (!wholesaleAppliesToService(line.serviceType, this.wholesaleDiscount)) {
        return sum;
      }
      return sum + lineListSubtotal(line);
    }, 0);
  }

  get wholesaleDiscountAmount(): number {
    if (!this.wholesaleAppliedPreview) return 0;
    return this.billableLines.reduce((sum, line) => {
      if (!wholesaleAppliesToService(line.serviceType, this.wholesaleDiscount)) {
        return sum;
      }
      const list = lineListUnitPrice(line);
      // Precio manual: sin descuento. Piso: costo + 10 %.
      const wholesale = line.unitPriceManual
        ? list
        : wholesalePriceFromList(
            list,
            this.wholesaleDiscount.percent,
            this.lineUnitCost(line),
          );
      const qty = Math.max(0, Number(line.quantity) || 0);
      return sum + Math.round((list - wholesale) * qty);
    }, 0);
  }

  /** Subtotal cobrado (lista − mayorista) antes del descuento manual. */
  get chargedSubtotal(): number {
    return this.billableLines.reduce(
      (sum, line) =>
        sum +
        linePreviewSubtotal(
          line,
          this.wholesaleAppliedPreview,
          this.wholesaleDiscount,
          this.lineUnitCost(line),
        ),
      0,
    );
  }

  get discountPercentMax(): number {
    return DISCOUNT_PERCENT_MAX;
  }

  /** Tope de descuento en $: subtotal cobrado − 1 (0 si no hay subtotal). */
  get discountAmountMax(): number {
    return Math.max(0, Math.round(this.chargedSubtotal) - 1);
  }

  get discountApplied(): number {
    const discount = discountPayloadFromMode(
      this.discountMode,
      this.discountPercent,
      this.discountAmount,
      this.chargedSubtotal,
    );
    return calculateDiscountValue(
      this.chargedSubtotal,
      discount.discountPercent,
      discount.discountAmount,
    );
  }

  get total(): number {
    const discount = discountPayloadFromMode(
      this.discountMode,
      this.discountPercent,
      this.discountAmount,
      this.chargedSubtotal,
    );
    return calculateTotalWithDiscount(
      this.chargedSubtotal,
      discount.discountPercent,
      discount.discountAmount,
    );
  }

  get hasDiscount(): boolean {
    return this.discountMode !== 'none';
  }

  get showProfitPreview(): boolean {
    return this.billableLines.length > 0;
  }

  get settingsReady(): boolean {
    return this.generalSettings != null && this.profitMargins != null;
  }

  get totalCost(): number {
    if (!this.profitMargins) return 0;
    return calculateOrderLinesCost(
      this.billableLines,
      this.products,
      this.profitMargins,
    );
  }

  get paymentFeePreview(): number {
    if (this.isQuoteForm || this.isEditing) return 0;
    return Math.max(0, Number(this.depositFeeInput) || 0);
  }

  /** Línea facturable en el formato de §16.6, con el precio que se cobra. */
  private profitInputFor(line: OrderLineDraft): LineProfitInput {
    const design = isDesignService(line.serviceType);
    let unitCost: number;
    if (design) {
      unitCost = Math.max(Number(line.unitCost) || 0, 0);
    } else if (isThirdPartyService(line.serviceType)) {
      unitCost = Math.max(Number(line.unitCost) || 0, 0);
    } else if (isSupplyOrderLine(line.serviceType)) {
      unitCost =
        line.unitCost != null && Number(line.unitCost) >= 0
          ? Number(line.unitCost)
          : Number(line.unitPrice) || 0;
    } else {
      unitCost = this.lineUnitCost(line);
    }
    const price = linePreviewUnitPrice(
      line,
      this.wholesaleAppliedPreview,
      this.wholesaleDiscount,
      this.lineUnitCost(line),
    );
    return toLineProfitInput(line, unitCost, price);
  }

  private summaryCache?: {
    key: string;
    summary: DocumentProfitSummary;
    rows: OrderSummaryRow[];
  };

  /**
   * Costo, % y total por línea más el cierre del documento (§16.6). Se
   * memoriza por firma para no armar arrays nuevos en cada ciclo de detección.
   */
  private get profitSummaryData(): {
    summary: DocumentProfitSummary;
    rows: OrderSummaryRow[];
  } {
    const lines = this.billableLines;
    const inputs = lines.map((line) => this.profitInputFor(line));
    const options = {
      discount: this.discountApplied,
      commission: this.paymentFeePreview,
    };
    const titles = lines.map((line) =>
      this.lineTitle(line, this.lines.indexOf(line)),
    );
    const key = JSON.stringify([inputs, options, titles]);
    if (this.summaryCache?.key === key) return this.summaryCache;
    const summary = documentProfitSummary(inputs, options);
    const rows: OrderSummaryRow[] = summary.lines.map((entry, index) => ({
      label: titles[index],
      cost: entry.cost,
      percent: entry.percent,
      total: entry.total,
      percentEditable: isLinePercentEditable(inputs[index]),
      negative: entry.profit < 0,
    }));
    this.summaryCache = { key, summary, rows };
    return this.summaryCache;
  }

  get summaryRows(): OrderSummaryRow[] {
    return this.profitSummaryData.rows;
  }

  get summarySubtotal(): number {
    return this.profitSummaryData.summary.subtotal;
  }

  get summaryCost(): number {
    return this.profitSummaryData.summary.cost;
  }

  /** Margen del subtotal: (subtotal − costo) ÷ bases de las líneas (2026-12-13). */
  get summarySubtotalPercent(): number | null {
    const { subtotal, cost, marginBase } = this.profitSummaryData.summary;
    return cost > 0 && marginBase > 0
      ? ((subtotal - cost) / marginBase) * 100
      : null;
  }

  /** Ganancia final: total − comisión del medio de pago − costo (§16.6). */
  get profit(): number {
    return this.profitSummaryData.summary.finalProfit;
  }

  get profitPercentOnCost(): number | null {
    return this.profitSummaryData.summary.finalPercent;
  }

  onSummaryLinePercent(event: { index: number; value: number | null }): void {
    const line = this.billableLines[event.index];
    if (!line || event.value === null) return;
    const input = this.profitInputFor(line);
    if (!isLinePercentEditable(input)) return;
    this.commitSummaryLine(line, applyLinePercent(input, event.value));
  }

  onSummaryLineTotal(event: { index: number; value: number | null }): void {
    const line = this.billableLines[event.index];
    if (!line || event.value === null) return;
    this.commitSummaryLine(
      line,
      applyLineTotal(this.profitInputFor(line), event.value),
    );
  }

  /** Misma línea que la caja de precio: se avisa a su componente (OnPush). */
  private commitSummaryLine(line: OrderLineDraft, next: LineProfitInput): void {
    writeLineProfitToLine(line, next);
    this.lineComponents?.forEach((component) => component.refresh());
    this.onLineChanged();
  }

  get listProfit(): number {
    return this.listSubtotal - this.discountApplied - this.summaryCost;
  }

  /**
   * La ganancia está inflada: hay Diseño o Modelado con precio pero sin costo
   * cargado (tarifa en $0 o sin definir). El servicio de un tercero ya no
   * entra: su costo se completa solo con el precio (§16.3).
   */
  get costIncomplete(): boolean {
    return this.billableLines.some((line) => {
      if (!isDesignService(line.serviceType)) return false;
      const price = Number(line.designUnitPrice ?? line.unitPrice) || 0;
      return price > 0 && (Number(line.unitCost) || 0) <= 0;
    });
  }

  get resellerSavings(): number {
    // El descuento manual suma solo si el cliente es revendedor o ya hay mayorista.
    if (!this.isResellerCustomer && !(this.wholesaleDiscountAmount > 0)) {
      return 0;
    }
    return this.wholesaleDiscountAmount + this.discountApplied;
  }

  get depositAmount(): number {
    return Math.round(this.total * DEPOSIT_FACTOR);
  }

  get depositAmountValue(): number | null {
    // La seña no se fuerza: vacío/0 crea el pedido sin pago (el 50 % es solo sugerencia).
    return this.depositAmountInput;
  }

  get balanceAfterDeposit(): number {
    const deposit = Math.max(0, Number(this.depositAmountValue) || 0);
    return Math.max(0, Math.round(this.total - deposit));
  }

  get wholesaleMinimumNotice(): WholesaleMinimumNotice {
    if (this.priceType !== PriceType.MAYORISTA) {
      return null;
    }
    // Recién con al menos una línea con precio (no apenas se elige cliente).
    const hasPricedLine = this.lines.some((line) => {
      if (isLineBlank(line)) return false;
      if (isDesignService(line.serviceType)) {
        return (Number(line.designUnitPrice ?? line.unitPrice) || 0) > 0;
      }
      return (Number(line.unitPrice) || 0) > 0;
    });
    if (!hasPricedLine) return null;

    const minimum = this.selectedCustomer?.wholesaleMinimum;
    if (minimum == null || !Number.isFinite(Number(minimum))) {
      return null;
    }
    const min = Number(minimum);
    if (meetsWholesaleMinimum(this.listSubtotal, min)) {
      return {
        kind: 'ok',
        message: `Supera la compra mínima mayorista de ${this.money(min)} de este cliente.`,
      };
    }
    return {
      kind: 'warn',
      message: `No llega a la compra mínima mayorista de ${this.money(min)} de este cliente: se cobra precio de lista.`,
    };
  }

  /**
   * Aviso global debajo de las líneas cuando hay productos con margen por
   * mayor por debajo del margen del área (mismo cálculo que en cada línea).
   */
  get lowWholesaleMarginNotice(): {
    message: string;
    namesLabel: string;
  } | null {
    if (!this.wholesaleAppliedPreview || !this.profitMargins) {
      return null;
    }

    const items: Array<{ name: string; margin: number; areaMargin: number }> =
      [];

    for (let index = 0; index < this.billableLines.length; index++) {
      const line = this.billableLines[index];
      if (!wholesaleAppliesToService(line.serviceType, this.wholesaleDiscount)) {
        continue;
      }
      if (line.unitPriceManual) {
        continue;
      }
      const list = lineListUnitPrice(line);
      const unitCost = this.lineUnitCost(line);
      const wholesale = wholesalePriceFromList(
        list,
        this.wholesaleDiscount.percent,
        unitCost,
      );
      const area = getMarginForService(line.serviceType, this.profitMargins);
      if (!isWholesaleMarginBelowArea(wholesale, unitCost, area)) {
        continue;
      }
      items.push({
        name: this.lineTitle(line, index),
        margin: wholesaleMarginPercentOnCost(wholesale, unitCost),
        areaMargin: area,
      });
    }

    if (!items.length) return null;

    const count = items.length;
    const head =
      count === 1
        ? '1 producto queda con margen bajo por mayor'
        : `${count} productos quedan con margen bajo por mayor`;

    const namesJoined =
      count === 1
        ? items[0].name
        : count === 2
          ? `${items[0].name} y ${items[1].name}`
          : `${items
              .slice(0, -1)
              .map((item) => item.name)
              .join(', ')} y ${items[count - 1].name}`;

    const sameMargin = items.every((item) => item.margin === items[0].margin);
    const namesLabel = sameMargin
      ? `${namesJoined}, ${items[0].margin}%`
      : items.map((item) => `${item.name} ${item.margin}%`).join(', ');

    const areaMargin = items[0].areaMargin;
    const discount = this.wholesaleDiscount.percent;
    return {
      message: `${head} (${namesLabel}). Su margen de lista es del ${areaMargin}%: con −${discount}% quedan cerca del costo.`,
      namesLabel,
    };
  }

  /** Subtítulo del modal según tipo de precio / variante. */
  get modalSubtitle(): string {
    const percent = this.wholesaleDiscount.percent;
    if (this.isQuoteForm) {
      if (this.priceType === PriceType.MAYORISTA) {
        return `Cotización para un revendedor · −${percent}% sobre el precio de lista`;
      }
      if (this.isEditing) {
        return 'Editá la cotización antes de confirmar el pedido.';
      }
      return 'Cotización para un cliente antes de confirmar el pedido';
    }
    if (this.priceType === PriceType.MAYORISTA) {
      return 'Pedido de revendedor · cada línea genera tareas en la cola de trabajo';
    }
    if (this.presetQuote) {
      return 'Revisá las líneas del presupuesto antes de generar el pedido.';
    }
    return 'Podés mezclar servicios en el mismo pedido. Cada línea genera tareas en la cola de trabajo.';
  }

  get showDepositBlock(): boolean {
    return !this.isQuoteForm && !this.isEditing;
  }

  lineTitle(line: OrderLineDraft, index: number): string {
    return (
      line.customName?.trim() ||
      this.productForLine(line)?.name ||
      `Línea ${index + 1}`
    );
  }

  onLineChanged(): void {
    // Mutaciones in-place en la línea; el resumen/totales se recalculan al leer getters.
    // Avisa al diálogo (p. ej. «Guardar borrador» en la barra mobile).
    this.uiMetaChange.emit();
  }

  unitPriceForLine(line: OrderLineDraft): number {
    return isDesignService(line.serviceType)
      ? this.designUnitPriceForLine(line)
      : Number(line.unitPrice) || 0;
  }

  get errorMarginPercent(): number {
    return Math.min(
      Math.max(Number(this.generalSettings?.errorMarginPercent) || 0, 0),
      100,
    );
  }

  /** Catálogo RESINA o presupuesto manual en modo resina. */
  isResinProductLine(line: OrderLineDraft): boolean {
    return isResinQuoteLine(line, this.productForLine(line));
  }

  fdmBreakdown(line: OrderLineDraft): CostBreakdown | null {
    if (!this.generalSettings) return null;
    const product = this.productForLine(line);
    const isResin = this.isResinProductLine(line);
    const resinType =
      product && 'resinType' in product && product.resinType
        ? product.resinType
        : line.resinType;
    const resinReady =
      isResin &&
      !!resinType &&
      ((Number(line.grams) || 0) > 0 || (Number(line.printTimeHours) || 0) > 0);
    if (!isResin && !isFdmQuoteConfigured(line)) return null;
    if (isResin && !resinReady) return null;

    // N1: FDM sin marca → promedio del tipo (igual que el selector).
    const filamentsForQuote = isResin
      ? undefined
      : (line.filaments ?? []).map((row) => ({ ...row, brand: undefined }));

    return this.costCalculator.calculateCost(
      {
        type: isResin ? ProductType.RESINA : ProductType.FDM,
        grams: Number(line.grams) || 0,
        printTimeHours: Number(line.printTimeHours) || 0,
        workTimeHours: Number(line.workTimeHours) || 0,
        filamentType: isResin
          ? undefined
          : (line.filamentType as FilamentType),
        filaments: filamentsForQuote?.length ? filamentsForQuote : undefined,
        brand:
          isResin && product && 'brand' in product
            ? product.brand
            : undefined,
        resinType: isResin ? resinType : undefined,
        washMinutes: isResin
          ? resolveOrderQuoteWashMinutes(line, product)
          : undefined,
        cureMinutes: isResin
          ? resolveOrderQuoteCureMinutes(line, product)
          : undefined,
      },
      { settings: this.generalSettings, supplies: this.suppliesForCost() },
    );
  }

  quoteFilaments(line: OrderLineDraft): FdmFilamentLine[] {
    if (!line.filaments?.length) {
      const restored = normalizeFdmFilaments(undefined, {
        grams: line.grams,
        filamentType: line.filamentType,
      });
      line.filaments = restored.length
        ? restored
        : [createEmptyFdmFilamentLine(line.filamentType ?? FilamentType.PLA)];
    }
    return line.filaments;
  }

  chargeModeFor(line: OrderLineDraft): 'hours' | 'fixed' {
    if (line.chargeMode) return line.chargeMode;
    return 'hours';
  }


  estampadoCosts(line: OrderLineDraft): {
    prints: number;
    supplies: number;
    press: number;
    labor: number;
    errorMargin: number;
    pressMinutes: number;
    energy: number;
    machine: number;
  } {
    const settings = this.generalSettings;
    const pressMinutes = totalEstampadoPressMinutes(line.estampadoPressCycles);
    if (!settings) {
      return {
        prints: 0,
        supplies: 0,
        press: 0,
        labor: 0,
        errorMargin: 0,
        pressMinutes,
        energy: 0,
        machine: 0,
      };
    }
    const prints = normalizeEstampadoPrints(line.estampadoPrints).reduce(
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
    const supplies = normalizeEstampadoSupplies(line.estampadoSupplies).reduce(
      (sum, entry) => {
        const supply = this.supplies.find((item) => item.id === entry.supplyId);
        return supply
          ? sum + (Number(supply.unitPrice) || 0) * (Number(entry.quantity) || 0)
          : sum;
      },
      0,
    );
    const overhead = calculateMachineOverhead(settings, ProductType.ESTAMPADO, {
      printTimeHours: 0,
      pressMinutes,
    });
    const labor = Math.round(
      (Number(line.workTimeHours) || 0) *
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
        processError +
        (percent ? Math.round(suppliesRounded * (percent / 100)) : 0),
      pressMinutes,
      energy: overhead.energyCost,
      machine: overhead.machineCost,
    };
  }

  onLinkPrintChange(
    line: OrderLineDraft,
    checked: boolean,
    index: number,
  ): void {
    line.linkPrint = checked;
    const modelUiId = ensureLineUiId(line);

    if (!checked) {
      this.lines = this.lines.filter(
        (row) => row.linkedModelUiId !== modelUiId,
      );
      return;
    }

    if (this.lines.some((row) => row.linkedModelUiId === modelUiId)) {
      return;
    }

    const printLine = createEmptyLine(ServiceType.IMPRESION_3D);
    printLine.linkedModelUiId = modelUiId;
    const concept = line.customName?.trim();
    printLine.customName = concept
      ? `Impresión · ${concept}`
      : 'Impresión de la pieza';
    printLine.quantity = line.quantity || 1;

    this.lines = [
      ...this.lines.slice(0, index + 1),
      printLine,
      ...this.lines.slice(index + 1),
    ];
  }


  /**
   * Insumos para costeo. Si el array del form aún está vacío, no pasar []
   * (taparía el store en ProductCostCalculationService y el alcohol sale $0).
   */
  private suppliesForCost(): Supply[] | undefined {
    return this.supplies.length ? this.supplies : undefined;
  }

  private suppliesWithoutPrice(): string[] {
    const names = new Set<string>();
    for (const line of this.lines) {
      if (!isEstampadoLine(line.serviceType)) continue;
      for (const entry of normalizeEstampadoSupplies(line.estampadoSupplies)) {
        const supply = this.supplies.find((item) => item.id === entry.supplyId);
        if (supply && !(Number(supply.unitPrice) > 0)) names.add(supply.name);
      }
    }
    return [...names];
  }

  plainAmount(value: number): string {
    return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(
      Number(value) || 0,
    );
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

  designMarginFor(line: OrderLineDraft): number {
    if (!this.profitMargins) return 0;
    return getMarginForService(line.serviceType, this.profitMargins);
  }

  ngOnInit(): void {
    const cached = this.settingsService.peekGeneralSettings();
    if (cached) {
      this.applyGeneralSettings(cached);
    }
    this.settingsService.getGeneralSettings().subscribe((settings) => {
      this.applyGeneralSettings(settings);
      this.syncDesignLineCosts({ preserveCost: this.isEditing });
      this.syncAllDesignPrintLines();
      this.syncAllFdmLines({
        preservePrice: this.isEditing,
        preserveCost: this.isEditing,
      });
      this.syncAllEstampadoLines({
        preservePrice: this.isEditing,
        preserveCost: this.isEditing,
      });
    });
    this.impresosService.getImpresos().subscribe((items) => {
      this.impresos = items;
      // B3: re-hidratar y costear cuando llegan impresos (dims/papel).
      this.hydrateEstampadoQuoteLines(this.lines);
      this.syncAllEstampadoLines({
        preservePrice: this.isEditing,
        preserveCost: this.isEditing,
      });
    });
    if (!this.isQuoteForm) {
      this.loadResponsibleChoices();
    }
    if (this.isQuoteForm) {
      // Todos los insumos: alcohol de lavado (Ajustes) + estampado.
      this.suppliesService
        .watchSupplies()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((items) => {
          this.supplies = items;
          // B3: re-costear con precios de insumos (antes unitCost podía quedar en 0).
          this.syncAllEstampadoLines({
            preservePrice: this.isEditing,
            preserveCost: this.isEditing,
          });
          this.syncAllFdmLines({
            preservePrice: this.isEditing,
            preserveCost: this.isEditing,
          });
        });
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (
      changes['order'] ||
      changes['quote'] ||
      changes['products'] ||
      changes['presetCustomerId'] ||
      changes['presetCartLines'] ||
      changes['presetQuote']
    ) {
      this.resetForm();
      this.uiMetaChange.emit();
      return;
    }

    // Catálogo de clientes llegó/actualizó: proponer mayorista + pill sin pisar líneas.
    if (changes['customers']) {
      this.applyResellerPriceTypeIfNeeded();
      this.uiMetaChange.emit();
    }
  }

  /** Si el usuario no eligió tipo a mano, alinea con el type del cliente. */
  private applyResellerPriceTypeIfNeeded(): void {
    if (this.priceTypeManual) return;
    this.priceType = this.isResellerCustomer
      ? PriceType.MAYORISTA
      : PriceType.LISTA;
  }

  serviceLabel(serviceType: ServiceType): string {
    return serviceTypeLabel(serviceType);
  }

  lineServiceOptions() {
    return this.serviceTypeOptions;
  }

  productForLine(line: OrderLineDraft): Product | undefined {
    return line.productId
      ? this.products.find((p) => p.id === line.productId)
      : undefined;
  }

  lineUnitCost(line: OrderLineDraft): number {
    // B3: si el desglose de estampado suma > 0 pero unitCost quedó en 0
    // (sync temprano sin insumos/impresos), mostrar la suma del desglose.
    if (
      isEstampadoLine(line.serviceType) &&
      isEstampadoQuoteConfigured(line)
    ) {
      if (line.unitCost != null && line.unitCost > 0) {
        return line.unitCost;
      }
      const est = this.estampadoCosts(line);
      const fromBreakdown =
        est.prints +
        est.supplies +
        est.press +
        est.labor +
        est.errorMargin;
      if (fromBreakdown > 0) return fromBreakdown;
    }
    if (line.unitCost != null && line.unitCost >= 0) {
      return line.unitCost;
    }
    return this.productUnitCost(line);
  }

  setDiscountMode(mode: DiscountMode): void {
    this.discountMode = mode;
    this.discountClampHint = '';
    if (mode === 'none') {
      this.discountPercent = 0;
      this.discountAmount = 0;
      return;
    }
    this.clampDiscountFields();
  }

  onDiscountPercentChange(raw: number | string): void {
    const n = Number(raw);
    this.discountClampHint = discountPercentClampMessage(n);
    this.discountPercent = clampDiscountPercent(n);
  }

  onDiscountAmountChange(raw: number | string): void {
    const n = Number(raw);
    const base = this.chargedSubtotal;
    this.discountClampHint = discountAmountClampMessage(n, base);
    this.discountAmount = clampDiscountAmount(n, base);
  }

  /** Ajusta %/$ al rango válido (tipeo, pegado o cambio de subtotal). */
  private clampDiscountFields(): void {
    if (this.discountMode === 'percent') {
      const before = this.discountPercent;
      this.discountPercent = clampDiscountPercent(before);
      if (this.discountPercent !== before) {
        this.discountClampHint = discountPercentClampMessage(before);
      }
    } else if (this.discountMode === 'amount') {
      const before = this.discountAmount;
      const base = this.chargedSubtotal;
      this.discountAmount = clampDiscountAmount(before, base);
      if (this.discountAmount !== before) {
        this.discountClampHint = discountAmountClampMessage(before, base);
      }
    } else {
      this.discountClampHint = '';
    }
  }

  onResponsibleUserIdChange(value: string): void {
    this.responsibleUserId = value;
    this.responsibleManual = true;
    this.responsibleError = value.trim() ? '' : 'Elegí un responsable';
  }

  onCustomerIdChange(customerId: string): void {
    this.customerId = customerId;
    this.applyResellerPriceTypeIfNeeded();
    this.uiMetaChange.emit();
  }

  onPriceTypeChange(value: PriceType): void {
    this.priceType = value;
    this.priceTypeManual = true;
    this.uiMetaChange.emit();
  }

  onSalesChannelChange(value: string | null): void {
    this.salesChannel =
      value && Object.values(SalesChannel).includes(value as SalesChannel)
        ? (value as SalesChannel)
        : null;
  }

  onDepositAmountChange(raw: number | null): void {
    this.depositAmountInput =
      raw === null || raw === ('' as unknown) ? null : Number(raw);
    this.autoDepositFee();
  }

  onDepositMethodChange(method: PaymentMethod): void {
    this.depositMethod = method;
    this.depositAccount = defaultAccountForMethod(method);
    this.autoDepositFee();
  }

  onDepositAccountChange(value: string): void {
    if (Object.values(TreasuryAccount).includes(value as TreasuryAccount)) {
      this.depositAccount = value as TreasuryAccount;
    }
  }

  onDepositFeeChange(raw: number | null): void {
    this.depositFeeTouched = true;
    this.depositFeeInput =
      raw === null || raw === ('' as unknown) ? null : Number(raw);
  }

  /** Comisión por defecto de Mercado Pago (§29.1) mientras no se toque. */
  private autoDepositFee(): void {
    if (this.depositFeeTouched) return;
    const fee = defaultPaymentFee(
      this.depositAmountValue,
      this.depositMethod,
      this.generalSettings?.integrations?.mercadoPago?.feePercent,
    );
    this.depositFeeInput = fee > 0 ? fee : null;
  }

  /**
   * Seña a registrar tras crear el pedido (alta). Null si monto 0/vacío.
   * Lo consume el dialog después del create.
   */
  getInitialDeposit(): CreateOrderPaymentPayload | null {
    if (!this.showDepositBlock) return null;
    const amount = Number(this.depositAmountValue);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const fee = Number(this.depositFeeInput);
    return {
      amount: Math.round(amount),
      deposit: true,
      method: this.depositMethod,
      account: this.depositAccount,
      // Comisión entre 0 y la seña (§29), como el servidor.
      ...(Number.isFinite(fee) && fee > 0
        ? { fee: Math.min(Math.round(fee), Math.round(amount)) }
        : {}),
    };
  }


  serviceRate(line: OrderLineDraft): number {
    if (!this.generalSettings) return 0;
    if (isGraphicDesignService(line.serviceType)) {
      return this.generalSettings.graphicDesignRatePerHour ?? 0;
    }
    if (line.serviceType === ServiceType.MODELADO) {
      return this.generalSettings.modelingRatePerHour ?? 0;
    }
    return 0;
  }

  designRateMissingHint(line: OrderLineDraft): string | null {
    if (!isDesignService(line.serviceType)) return null;
    if (this.serviceRate(line) > 0) return null;
    return isGraphicDesignService(line.serviceType)
      ? 'Tarifa de diseño sin cargar en Ajustes'
      : 'Tarifa de modelado sin cargar en Ajustes';
  }

  /** §10: la entrega sugerida son 7 días de calendario, no días hábiles. */
  private countCalendarDaysFromToday(dueDateInput: string): number {
    const due = new Date(`${dueDateInput}T12:00:00`);
    if (Number.isNaN(due.getTime())) return 0;
    const start = new Date();
    start.setHours(12, 0, 0, 0);
    if (due < start) return 0;
    return Math.round((due.getTime() - start.getTime()) / 86_400_000);
  }

  designUnitPriceForLine(line: OrderLineDraft): number {
    return line.designUnitPrice ?? line.unitPrice;
  }

  linePriceTotal(line: OrderLineDraft): number {
    return calculateLinePriceTotal(line);
  }

  productUnitCost(line: OrderLineDraft): number {
    const product = this.products.find((p) => p.id === line.productId);
    return resolveProductUnitCost(product, this.products, new Set(), {
      laborCostPerHour: this.generalSettings?.laborCostPerHour,
      supplyUnitPrice: (id) =>
        Number(this.supplies.find((item) => item.id === id)?.unitPrice) || 0,
      errorMarginPercent: this.generalSettings?.errorMarginPercent,
    });
  }

  /** Reservas del pedido que se edita, por producto (el backend las excluye del disponible). */
  get ownReservedByProduct(): Record<string, number> {
    if (this.ownReservedCache?.order === this.order) {
      return this.ownReservedCache.value;
    }
    const result: Record<string, number> = {};
    for (const item of this.order?.items ?? []) {
      if (!item.productId) continue;
      result[item.productId] =
        (result[item.productId] ?? 0) + (item.reservedQuantity ?? 0);
    }
    this.ownReservedCache = { order: this.order, value: result };
    return result;
  }

  private ownReservedCache: {
    order: Order | null;
    value: Record<string, number>;
  } | null = null;

  lineStockHint(line: OrderLineDraft): string | null {
    const product = this.products.find((p) => p.id === line.productId);
    return orderLineStockHint(
      line,
      product,
      this.products,
      this.ownReservedByProduct[line.productId ?? ''] ?? 0,
    );
  }

  addLine(): void {
    this.lines = [...this.lines, createEmptyLine(ServiceType.IMPRESION_3D)];
    this.uiMetaChange.emit();
  }

  addSupplyLine(): void {
    this.lines = [...this.lines, createSupplyLine()];
    this.uiMetaChange.emit();
  }

  addThirdPartyLine(): void {
    this.lines = [...this.lines, createThirdPartyLine()];
    this.uiMetaChange.emit();
  }

  removeLine(index: number): void {
    if (this.lines.length === 1) {
      this.lines = [createEmptyLine(ServiceType.IMPRESION_3D)];
      this.uiMetaChange.emit();
      return;
    }
    const removed = this.lines[index];
    const linkedId = removed?.uiId;
    this.lines = this.lines.filter((line, i) => {
      if (i === index) return false;
      if (linkedId && line.linkedModelUiId === linkedId) return false;
      return true;
    });
    if (!this.lines.length) {
      this.lines = [createEmptyLine(ServiceType.IMPRESION_3D)];
    }
    this.uiMetaChange.emit();
  }

  /** Se intentó guardar al menos una vez: recién ahí se muestran los errores sin tocar. */
  submitAttempted = false;

  onSubmit(asDraft = false): void {
    this.submitAttempted = true;
    this.clampDiscountFields();
    if (!this.canSubmit(asDraft)) return;
    const validLines = this.lines.filter((line) => isLineValid(line));
    const discount = discountPayloadFromMode(
      this.discountMode,
      this.discountPercent,
      this.discountAmount,
      this.subtotal,
    );
    const items = buildOrderItems(validLines, this.products);
    const shared = {
      items,
      discountPercent: discount.discountPercent,
      discountAmount: discount.discountAmount,
      ...(this.customerId.trim() ? { customerId: this.customerId.trim() } : {}),
    };

    // Venta a pérdida: el vendedor confirma y da un motivo (§16).
    // Mismas líneas que total/totalCost (E135).
    const loss = detectLossSale(this.lossSaleItems(), this.total);
    if (!loss.isLoss) {
      this.emitSave(shared, asDraft);
      return;
    }
    const existing = this.existingLossDocument();
    const sameLossSet =
      !!existing?.lossReason &&
      lossSaleSignature(
        detectLossSale(
          existing.items.map((item) => this.persistedLossItem(item)),
          existing.total,
        ),
      ) ===
        lossSaleSignature(loss);
    if (sameLossSet && existing) {
      this.emitSave(shared, asDraft, {
        lossReason: existing.lossReason!,
        lossReasonNote: existing.lossReasonNote,
      });
      return;
    }
    this.formDialogs
      .openLossSale({
        lines: loss.lines,
        profit: loss.profit,
        profitNegative: loss.profitNegative,
        lossReason: existing?.lossReason,
        lossReasonNote: existing?.lossReasonNote,
        ...(this.isQuoteForm ? { confirmLabel: 'Guardar igual' } : {}),
      })
      .subscribe((result) => {
        if (!result) return;
        this.emitSave(shared, asDraft, result);
      });
  }

  /** Ítems de las líneas facturables para el aviso de venta a pérdida. */
  private lossSaleItems(): LossSaleItemInput[] {
    const lines = this.billableLines;
    return buildOrderItems(lines, this.products, isLineBillable).map(
      (item, index) => ({
        ...item,
        // El payload no lleva el costo de la impresión de diseño/modelado.
        printUnitCost: lines[index]?.includesPrint
          ? lines[index].printUnitCost
          : undefined,
      }),
    );
  }

  /**
   * Ítem ya guardado en el formato del aviso. Su impresión (diseño/modelado)
   * se guarda a precio de costo, así que su costo es el precio de impresión.
   */
  private persistedLossItem(item: LossSaleItemInput): LossSaleItemInput {
    return {
      ...item,
      printUnitCost: item.includesPrint
        ? resolveLinePrintUnitPrice(item)
        : undefined,
    };
  }

  /** Documento original (pedido, presupuesto o presupuesto de origen) con su motivo. */
  private existingLossDocument(): {
    items: LossSaleItemInput[];
    total: number;
    lossReason?: string;
    lossReasonNote?: string;
  } | null {
    return this.order ?? this.quote ?? this.presetQuote ?? null;
  }

  private emitSave(
    shared: {
      items: OrderItemPayload[];
      discountPercent: number | undefined;
      discountAmount: number | undefined;
      customerId?: string;
    },
    asDraft: boolean,
    lossFields?: { lossReason: string; lossReasonNote?: string },
  ): void {
    const lossPayload = lossFields
      ? {
          lossReason: lossFields.lossReason,
          ...(lossFields.lossReasonNote
            ? { lossReasonNote: lossFields.lossReasonNote }
            : {}),
        }
      : {};
    const validLines = this.lines.filter((line) => isLineValid(line));

    if (this.isQuoteForm) {
      this.save.emit({
        ...shared,
        ...lossPayload,
        description: hasRichTextContent(this.description)
          ? sanitizeRichTextHtml(this.description)
          : '',
        attachments: [...this.attachments],
        status:
          asDraft && !this.keepsQuoteStatus
            ? QuoteStatus.BORRADOR
            : QuoteStatus.ENVIADO,
        priceType: this.priceType,
        salesChannel: this.salesChannel,
      } satisfies CreateQuotePayload);
      return;
    }

    this.save.emit({
      ...shared,
      ...lossPayload,
      services: deriveOrderServices(validLines),
      description: hasRichTextContent(this.description)
        ? sanitizeRichTextHtml(this.description)
        : undefined,
      attachments: [...this.attachments],
      notes: this.notes.trim() || undefined,
      dueDate: toOrderDueDate(this.dueDate),
      priceType: this.priceType,
      salesChannel: this.salesChannel,
      responsibleUserId: this.responsibleUserId.trim(),
    } satisfies CreateOrderPayload);
  }

  openNewCustomer(): void {
    this.formDialogs.openCustomer().subscribe((customer) => {
      if (!customer) return;
      this.customerCreated.emit(customer);
      this.onCustomerIdChange(customer.id);
    });
  }

  get dueDateError(): string {
    if (this.isQuoteForm || !this.dueDate) return '';
    return isDueDateAfterToday(this.dueDate) ? '' : DUE_DATE_AFTER_TODAY_MESSAGE;
  }

  get minDueDate(): string {
    return minimumDueDate();
  }

  /** True tras interacción del usuario; ignora defaults/sync al abrir. */
  private userEdited = false;

  /** True si el usuario cambió un valor respecto del estado inicial. */
  hasUnsavedChanges(): boolean {
    if (this.userEdited) return true;
    // Selecciones por listas desplegables o botones "agregar línea" no siempre
    // disparan input/change: si el form nuevo ya tiene datos cargados, es dirty.
    if (this.isEditing || this.isQuoteForm) return false;
    return (
      this.lines.length > 1 ||
      this.lines.some((line) => !!line.productId || !!line.customName?.trim())
    ) && !this.presetCartLines.length && !this.presetQuote;
  }

  @HostListener('input')
  @HostListener('change')
  onFormFieldEdit(): void {
    this.userEdited = true;
  }

  /**
   * Solo marca dirty en controles que cambian valor (chips/segmentos),
   * no en stepper, Enter ni botones de navegación del form.
   */
  @HostListener('click', ['$event'])
  onFormClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('[data-discard-safe]')) return;
    if (target.closest('db-mobile-stepper, .m-stepper, [data-stepper]')) return;
    if (
      target.closest(
        '.discount-segment, .quote-chip, .quote-charge__segment, input[type="checkbox"], input[type="radio"]',
      )
    ) {
      this.userEdited = true;
    }
  }

  /** Borrador: sin cliente OK. Crear/Enviado: exige cliente. */
  canSubmit(asDraft = false): boolean {
    this.clampDiscountFields();
    if (this.isQuoteForm) {
      return this.quoteSubmitMissing(asDraft).length === 0;
    }
    return this.submitMissing.length === 0;
  }

  expandDetails(): void {
    this.detailsExpanded = true;
  }

  private syncDetailsExpanded(): void {
    this.detailsExpanded =
      hasRichTextContent(this.description) || !!this.notes?.trim();
  }

  /**
   * Motivos legibles por línea inválida, reusando los mismos chequeos
   * que `isLineValid` / mensajes de error de línea.
   */
  private lineMissingReasons(line: OrderLineDraft, lineNumber: number): string[] {
    return buildLineMissingReasons(line, lineNumber, this.productForLine(line));
  }

  get quoteNeedsCustomerHint(): string {
    if (!this.isQuoteForm || this.customerId.trim()) return '';
    return 'Elegí un cliente para crear el presupuesto (Enviado). El borrador puede guardarse sin cliente.';
  }

  /** Líneas incompletas que no se guardan en el borrador. */
  get draftIncompleteLinesNote(): string {
    if (!this.isQuoteForm || this.keepsQuoteStatus) return '';
    const incomplete = this.lines.filter(
      (line) => !isLineBlank(line) && !isLineValid(line),
    ).length;
    if (!incomplete) return '';
    const noun = incomplete === 1 ? 'línea incompleta' : 'líneas incompletas';
    return `${incomplete} ${noun}: el borrador las deja afuera hasta que las completes.`;
  }

  /** Aviso del pie de presupuesto: distingue borrador guardable de envío. */
  get quoteFooterLabel(): string {
    if (!this.isQuoteForm) return this.submitMissingLabel;
    const send = this.quoteSubmitMissing(false);
    if (!send.length) return '';
    const draft = this.quoteSubmitMissing(true);
    if (draft.length === 0) {
      return `Para crear el presupuesto falta: ${send.join(', ')}. Podés guardarlo como borrador.`;
    }
    return `Falta: ${send.join(', ')}`;
  }

  /** Qué falta para «Guardar borrador» (vacío si se puede guardar). */
  get draftMissingLabel(): string {
    if (!this.isQuoteForm) return '';
    const items = this.quoteSubmitMissing(true);
    return items.length ? `Borrador: falta ${items.join(', ')}` : '';
  }

  private loadResponsibleChoices(): void {
    this.rememberSessionUid(this.userAccess.peekCurrentUser());
    this.applyDefaultResponsible();

    this.userAccess
      .loadCurrentUser()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (profile) => {
          this.rememberSessionUid(profile);
          this.applyDefaultResponsible();
          this.cdr.markForCheck();
        },
        error: () => this.cdr.markForCheck(),
      });

    this.userAccess
      .listOrderResponsibles()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (users) => {
          this.responsibleOptions = users.map((user) => ({
            value: user.firebaseUid,
            label: user.displayName,
          }));
          if (this.responsibleError.startsWith('No se pudo cargar')) {
            this.responsibleError = '';
          }
          this.applyDefaultResponsible();
          this.cdr.markForCheck();
        },
        error: () => {
          this.responsibleError = 'No se pudo cargar la lista de responsables';
          this.cdr.markForCheck();
        },
      });
  }

  private rememberSessionUid(profile: CurrentUserResponse | null): void {
    if (!profile || !('firebaseUid' in profile) || !profile.firebaseUid) return;
    this.sessionFirebaseUid = profile.firebaseUid;
  }

  private applyDefaultResponsible(): void {
    if (this.isQuoteForm || this.responsibleManual) return;
    if (this.order?.responsibleUserId) {
      this.responsibleUserId = this.order.responsibleUserId;
      return;
    }
    if (!this.responsibleUserId && this.sessionFirebaseUid) {
      this.responsibleUserId = this.sessionFirebaseUid;
    }
  }

  private resetForm(): void {
    this.priceTypeManual = false;
    this.responsibleManual = false;
    this.responsibleError = '';
    this.responsibleUserId = this.isQuoteForm
      ? ''
      : (this.order?.responsibleUserId ?? this.sessionFirebaseUid);
    this.depositAmountInput = null;
    this.depositFeeInput = null;
    this.depositFeeTouched = false;
    this.depositMethod = PaymentMethod.EFECTIVO;
    this.depositAccount = defaultAccountForMethod(this.depositMethod);

    if (this.isQuoteForm && this.quote) {
      this.customerId = this.quote.customerId ?? '';
      this.description = this.quote.description ?? '';
      this.attachments = [...(this.quote.attachments ?? [])];
      this.notes = '';
      this.lines = this.quote.items.map((item) => lineFromQuoteItem(item));
      this.hydrateFdmColorSelectors(this.lines);
      this.hydrateEstampadoQuoteLines(this.lines);
      this.discountMode = discountModeFromValues(
        this.quote.discountPercent,
        this.quote.discountAmount,
      );
      this.discountPercent = this.quote.discountPercent ?? 0;
      this.discountAmount = this.quote.discountAmount ?? 0;
      this.priceType = this.quote.priceType ?? PriceType.LISTA;
      this.salesChannel = this.quote.salesChannel ?? null;
      this.priceTypeManual = !!this.quote.priceType;
      if (!this.priceTypeManual && this.isResellerCustomer) {
        this.priceType = PriceType.MAYORISTA;
      }
    } else if (this.presetQuote) {
      this.customerId = this.presetQuote.customerId ?? '';
      this.dueDate = defaultDueDate();
      this.description = this.presetQuote.description ?? '';
      this.attachments = [...(this.presetQuote.attachments ?? [])];
      this.notes = '';
      this.lines = this.presetQuote.items.map((item) => lineFromQuoteItem(item));
      this.hydrateFdmColorSelectors(this.lines);
      this.hydrateEstampadoQuoteLines(this.lines);
      this.discountMode = discountModeFromValues(
        this.presetQuote.discountPercent,
        this.presetQuote.discountAmount,
      );
      this.discountPercent = this.presetQuote.discountPercent ?? 0;
      this.discountAmount = this.presetQuote.discountAmount ?? 0;
      this.priceType = this.presetQuote.priceType ?? PriceType.LISTA;
      this.salesChannel = this.presetQuote.salesChannel ?? null;
      this.priceTypeManual = !!this.presetQuote.priceType;
      if (!this.priceTypeManual && this.isResellerCustomer) {
        this.priceType = PriceType.MAYORISTA;
      }
    } else if (this.order) {
      this.customerId = this.order.customerId ?? '';
      this.dueDate = toDateInputValue(this.order.dueDate);
      this.description = this.order.description ?? '';
      this.attachments = [...(this.order.attachments ?? [])];
      this.notes = this.order.notes ?? '';
      this.lines = this.order.items.map((item) => lineFromOrderItem(item));
      this.hydrateFdmColorSelectors(this.lines);
      this.hydrateEstampadoQuoteLines(this.lines);
      this.discountMode = discountModeFromValues(
        this.order.discountPercent,
        this.order.discountAmount,
      );
      this.discountPercent = this.order.discountPercent ?? 0;
      this.discountAmount = this.order.discountAmount ?? 0;
      this.priceType = this.order.priceType ?? PriceType.LISTA;
      this.salesChannel = this.order.salesChannel ?? null;
      this.priceTypeManual = !!this.order.priceType;
      if (!this.priceTypeManual && this.isResellerCustomer) {
        this.priceType = PriceType.MAYORISTA;
      }
    } else if (this.presetCartLines.length && this.products.length) {
      this.customerId = this.presetCustomerId;
      this.dueDate = defaultDueDate();
      this.description = '';
      this.attachments = [];
      this.notes = '';
      this.lines = orderLinesFromSaleCart(this.presetCartLines, this.products);
      this.discountMode = 'none';
      this.discountPercent = 0;
      this.discountAmount = 0;
      this.salesChannel = null;
      this.priceType = this.isResellerCustomer
        ? PriceType.MAYORISTA
        : PriceType.LISTA;
    } else {
      this.customerId = this.presetCustomerId;
      this.dueDate = defaultDueDate();
      this.description = '';
      this.attachments = [];
      this.notes = '';
      this.lines = [createEmptyLine(ServiceType.IMPRESION_3D)];
      this.discountMode = 'none';
      this.discountPercent = 0;
      this.discountAmount = 0;
      this.salesChannel = null;
      this.priceType = this.isResellerCustomer
        ? PriceType.MAYORISTA
        : PriceType.LISTA;
    }
    this.relinkPrintLinesFromModelado();
    this.syncDesignLineCosts({ preserveCost: this.isEditing });
    this.syncAllDesignPrintLines();
    this.syncAllFdmLines({
      preservePrice: this.isEditing,
      preserveCost: this.isEditing,
    });
    this.syncAllEstampadoLines({
      preservePrice: this.isEditing,
      preserveCost: this.isEditing,
    });
    this.clampDiscountFields();
    this.syncDetailsExpanded();
    this.userEdited = false;
    // Init/async (Enter en campos, sync de líneas) no debe pedir descartar.
    queueMicrotask(() => {
      this.userEdited = false;
    });
  }

  /**
   * N4: al reabrir, reatacha la línea 3D siguiente a un modelado con linkPrint.
   */
  private relinkPrintLinesFromModelado(): void {
    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i];
      ensureLineUiId(line);
      if (
        !line.linkPrint ||
        !isDesignService(line.serviceType) ||
        isGraphicDesignService(line.serviceType)
      ) {
        continue;
      }
      if (this.lines.some((row) => row.linkedModelUiId === line.uiId)) {
        continue;
      }
      const next = this.lines[i + 1];
      if (next && isImpresion3DLine(next.serviceType)) {
        ensureLineUiId(next);
        next.linkedModelUiId = line.uiId;
      }
    }
  }

  private syncAllFdmLines(options?: {
    preservePrice?: boolean;
    preserveCost?: boolean;
  }): void {
    if (!this.generalSettings) return;
    for (const line of this.lines) {
      if (isImpresion3DLine(line.serviceType)) {
        this.syncFdmLine(line, options);
      }
    }
  }

  private syncAllEstampadoLines(options?: {
    preservePrice?: boolean;
    preserveCost?: boolean;
  }): void {
    if (!this.generalSettings) return;
    for (const line of this.lines) {
      if (isEstampadoLine(line.serviceType)) {
        this.syncEstampadoLine(line, options);
      }
    }
  }

  /**
   * B11: al editar, asegurar filas de filamento con color normalizado
   * (Indistinto o el del producto) para que el selector se renderice.
   * No reemplaza el desglose completo (B2); solo hidrata color/filamentos faltantes.
   */
  private hydrateFdmColorSelectors(lines: OrderLineDraft[]): void {
    for (const line of lines) {
      if (!isImpresion3DLine(line.serviceType)) continue;
      const product = this.products.find((p) => p.id === line.productId);
      if (!line.filaments?.length && line.productId?.trim()) {
        applyProductSpecsToFdmLine(line, product, this.products);
      }
      // Resina (catálogo o manual) no usa filamentos; no inventar PLA.
      if (isResinQuoteLine(line, product)) {
        line.filaments = undefined;
        if (!line.productId?.trim() && !line.printProcess) {
          line.printProcess = 'resina';
        }
        continue;
      }
      if (!line.productId?.trim() && !line.printProcess) {
        line.printProcess = 'fdm';
      }
      if (line.filaments?.length) {
        line.filaments = normalizeFdmFilaments(line.filaments);
      } else {
        this.quoteFilaments(line);
      }
    }
  }

  /**
   * B3: normalizar desglose de estampado al abrir; si falta (catálogo),
   * tomar prints/press/supplies del producto antes de costear.
   */
  private hydrateEstampadoQuoteLines(lines: OrderLineDraft[]): void {
    for (const line of lines) {
      if (!isEstampadoLine(line.serviceType)) continue;
      hydrateEstampadoQuoteSpecs(
        line,
        this.products.find((p) => p.id === line.productId),
        this.impresos,
      );
    }
  }

  private syncFdmLine(
    line: OrderLineDraft,
    options?: { preservePrice?: boolean; preserveCost?: boolean },
  ): void {
    if (!this.generalSettings || !this.profitMargins) return;

    const product = this.productForLine(line);
    const isResin = this.isResinProductLine(line);
    const resinType =
      product && 'resinType' in product && product.resinType
        ? product.resinType
        : line.resinType;
    const resinConfigured = isResin && isResinQuoteConfigured({
      ...line,
      resinType,
      printProcess: isResin ? 'resina' : line.printProcess,
    });
    const configured =
      (!isResin && isFdmQuoteConfigured(line)) || resinConfigured;
    const hasSupplies = lineHasCatalogSupplies(line);

    // Costear; precio/costo se preservan si son manual/snapshot o al reabrir.
    // Un insumo solo también entra: el proceso puede seguir en 0.
    if (configured || hasSupplies) {
      syncFdmQuotePricing(
        line,
        this.generalSettings,
        this.costCalculator,
        impresion3DMargin(this.profitMargins),
        {
          ...options,
          preservePrice: options?.preservePrice || !!line.unitPriceManual,
          preserveCost: options?.preserveCost,
          supplies: this.supplies,
          productType: isResin
            ? ProductType.RESINA
            : product?.type === ProductType.FDM ||
                product?.type === ProductType.COMBO
              ? product.type
              : ProductType.FDM,
          // N1: marca solo para resina de catálogo; FDM/manual por promedio.
          brand:
            isResin && product && 'brand' in product
              ? product.brand
              : undefined,
          resinType: isResin ? resinType : undefined,
          washMinutes: isResin
            ? resolveOrderQuoteWashMinutes(line, product)
            : undefined,
          cureMinutes: isResin
            ? resolveOrderQuoteCureMinutes(line, product)
            : undefined,
        },
      );
      return;
    }

    const keepCost =
      options?.preserveCost &&
      line.unitCost != null &&
      Number.isFinite(Number(line.unitCost));
    const keepPrice = options?.preservePrice || !!line.unitPriceManual;
    if (!keepCost) {
      // Catálogo sin specs configurables en el form: usar costo del producto.
      if (product && Number(product.cost) > 0) {
        line.unitCost = product.cost;
      } else if (!keepPrice) {
        line.unitCost = 0;
      }
    }
    if (!keepPrice) {
      if (product && Number(product.price) > 0) {
        line.unitPrice = productSalePrice(product);
      } else {
        line.unitPrice = 0;
      }
    }
  }

  private syncEstampadoLine(
    line: OrderLineDraft,
    options?: { preservePrice?: boolean; preserveCost?: boolean },
  ): void {
    if (!this.generalSettings || !this.profitMargins) return;

    if (isEstampadoQuoteConfigured(line)) {
      syncEstampadoQuotePricing(
        line,
        this.generalSettings,
        this.costCalculator,
        estampadoMargin(this.profitMargins),
        {
          ...options,
          preservePrice: options?.preservePrice || !!line.unitPriceManual,
          preserveCost: options?.preserveCost,
          // Misma fuente que el desglose de la UI (evita unitCost 0 por store vacío).
          supplies: this.supplies,
          impresos: this.impresos,
        },
      );
      return;
    }

    const keepCost =
      options?.preserveCost &&
      line.unitCost != null &&
      Number.isFinite(Number(line.unitCost));
    const keepPrice = options?.preservePrice || !!line.unitPriceManual;
    if (!keepCost) {
      const product = this.productForLine(line);
      if (product && Number(product.cost) > 0) {
        line.unitCost = product.cost;
      } else if (!keepPrice) {
        line.unitCost = 0;
      }
    }
    if (!keepPrice) {
      const product = this.productForLine(line);
      if (product && Number(product.price) > 0) {
        line.unitPrice = productSalePrice(product);
      } else {
        line.unitPrice = 0;
      }
    }
  }

  private applyGeneralSettings(settings: GeneralSettings): void {
    this.generalSettings = settings;
    this.profitMargins = normalizeProfitMargins(settings.profitMargins);
    this.wholesaleDiscount = normalizeWholesaleDiscount(
      settings.wholesaleDiscount,
    );
  }

  /** Costo de diseño/modelado: horas × tarifa, o el costo cargado en precio fijo. */
  private designServiceCost(line: OrderLineDraft): number {
    if (this.chargeModeFor(line) === 'fixed') {
      return Math.max(0, Math.round(Number(line.unitCost) || 0));
    }
    const hours = Math.max(0, Number(line.budgetedHours) || 0);
    return Math.round(this.serviceRate(line) * hours);
  }

  private applyDesignBudget(line: OrderLineDraft): void {
    if (!this.profitMargins) return;
    const hours = Math.max(0, Number(line.budgetedHours) || 0);
    line.budgetedHours = hours;
    const cost = this.designServiceCost(line);
    line.unitCost = cost;
    const price = priceFromCostAndMargin(cost, this.designMarginFor(line));
    line.unitPrice = price;
    line.designUnitPrice = price;
    this.syncDesignPrintLine(line);
  }

  private syncDesignLineCosts(options?: { preserveCost?: boolean }): void {
    for (const line of this.lines) {
      if (!isDesignService(line.serviceType)) continue;
      line.budgetedHours ??= 0;

      // Vacío + horas: sugerir desde tarifa. Nunca inventar costo = precio ÷ margen.
      if (
        (line.unitPrice ?? 0) <= 0 &&
        (line.unitCost ?? 0) <= 0 &&
        this.chargeModeFor(line) === 'hours' &&
        (line.budgetedHours ?? 0) > 0 &&
        this.profitMargins
      ) {
        this.applyDesignBudget(line);
        continue;
      }

      // Al reabrir: conservar snapshot de unitCost si ya vino de la API.
      const keepCost =
        options?.preserveCost &&
        line.unitCost != null &&
        Number.isFinite(Number(line.unitCost));
      if (!keepCost) {
        line.unitCost = this.designServiceCost(line);
      }

      if (line.includesPrint) {
        if (line.designUnitPrice == null && line.unitPrice > 0) {
          line.designUnitPrice = Math.max(
            line.unitPrice - (line.printUnitPrice ?? 0),
            0,
          );
        }
        continue;
      }

      if (line.unitPrice > 0 || line.unitPriceManual) {
        line.designUnitPrice = line.unitPrice;
      } else if ((line.unitCost ?? 0) > 0 && this.profitMargins) {
        line.unitPrice = priceFromCostAndMargin(
          line.unitCost!,
          this.designMarginFor(line),
        );
        line.designUnitPrice = line.unitPrice;
      } else {
        line.unitPrice = 0;
        line.designUnitPrice = 0;
      }
    }
  }

  private syncAllDesignPrintLines(): void {
    if (!this.generalSettings) return;
    for (const line of this.lines) {
      if (isDesignService(line.serviceType) && line.includesPrint) {
        syncDesignPrintPricing(line, this.generalSettings);
      }
    }
  }

  private syncDesignPrintLine(line: OrderLineDraft): void {
    if (!this.generalSettings || !line.includesPrint) {
      if (!line.includesPrint) {
        line.unitPrice = line.designUnitPrice ?? line.unitPrice;
      }
      return;
    }
    syncDesignPrintPricing(line, this.generalSettings);
  }
}
