import {
  storedWholesaleFloorApplied,
  WHOLESALE_FLOOR_NOTE,
} from '../../../shared/utils/wholesale-example.util';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  Quote,
  QuoteItem,
  QuoteStatus,
} from '../../../core/models';
import { CustomersService } from '../../../core/services/customers.service';
import { QuotesService } from '../../../core/services/quotes.service';
import { RealtimeService } from '../../../core/services/realtime.service';
import { FormDialogService } from '../../../modals/public-api';
import {
  DbButtonComponent,
  DbInlineNumberComponent,
  DbServiceBadgesComponent,
  DbSkeletonComponent,
  DbStateMessageComponent,
  DbStatusBadgeComponent,
  MobileBarComponent,
  MobileDockComponent,
  MobileSheetComponent,
  MobileTotalsComponent,
  type MobileDockAction,
  type MobileTotalRow,
} from '@general-components';
import { extractApiErrorMessage } from '../../../shared/utils/api-error';
import {
  applyLinePercent,
  applyLineTotal,
  documentProfitSummary,
  isLinePercentEditable,
  lineCost,
  lineProfit,
  type DocumentProfitSummary,
  type LineProfit,
} from '../../../shared/utils/line-profit.util';
import {
  detectLossSale,
  lossSaleSignature,
} from '../../../shared/utils/loss-sale.util';
import type { QuoteLineEdit } from './quote-detail-lines/quote-detail-lines.component';
import {
  QUOTE_EXPIRED_HINT,
  canGenerateOrderFromQuote,
  formatQuoteValidityLabel,
  isQuoteEditable,
  quoteStatusLabelFor,
  quoteStatusPillClass,
} from '../../../shared/utils/quote.helpers';
import {
  isQuoteExpired,
  quoteValidUntilNumeric,
} from '../../../shared/utils/quote-validity.util';
import {
  buildQuoteShareText,
  quoteWhatsAppUrl,
} from '../../../shared/utils/quote-share.util';
import { WA_KEY_QUOTE } from '../../../shared/utils/whatsapp-template-key.util';
import { WhatsAppNotifyComponent } from '../../../components/whatsapp-notify/whatsapp-notify.component';
import {
  calculateLinePriceTotal,
  calculateOrderDiscount,
  orderItemsToPayload,
  calculateOrderSubtotal,
  isDesignService,
} from '../../../shared/utils/order.helpers';
import { resolveLinePrintUnitPrice } from '../../../shared/utils/design-print.util';
import { DEPOSIT_FACTOR } from '../../../shared/utils/quote-document.util';
import { salesChannelLabel } from '../../../shared/utils/v1-labels.util';
import { QUOTE_STATUS_LABELS, serviceTypeLabel } from '../../../shared/constants/labels';
import {
  CurrencyArsPipe,
  DateShortPipe,
  RichTextPipe,
} from '../../../shared/pipes/labels.pipe';
import { QuoteDetailLinesComponent } from './quote-detail-lines/quote-detail-lines.component';
import { LossSaleNoticeComponent } from '../../../components/loss-sale-notice/loss-sale-notice.component';
import { DocumentAttachmentsViewComponent } from '../../../components/document-attachments-view/document-attachments-view.component';

@Component({
  selector: 'app-quote-detail',
  standalone: true,
  imports: [
    LossSaleNoticeComponent,
    DocumentAttachmentsViewComponent,
    WhatsAppNotifyComponent,
    RouterLink,
    DateShortPipe,
    RichTextPipe,
    CurrencyArsPipe,
    DbSkeletonComponent,
    DbStateMessageComponent,
    DbButtonComponent,
    DbInlineNumberComponent,
    DbStatusBadgeComponent,
    DbServiceBadgesComponent,
    MobileBarComponent,
    MobileDockComponent,
    MobileSheetComponent,
    MobileTotalsComponent,
    QuoteDetailLinesComponent,
  ],
  templateUrl: './quote-detail.component.html',
  styleUrl: './quote-detail.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [CurrencyArsPipe],
})
export class QuoteDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly quotesService = inject(QuotesService);
  private readonly customersService = inject(CustomersService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly currencyArs = inject(CurrencyArsPipe);

  quote: Quote | null = null;
  loading = true;
  notFound = false;
  statusLoading = false;
  generatingOrder = false;
  mobileActionsOpen = false;
  renewing = false;
  customerPhone: string | null = null;
  readonly quoteTemplateKey = WA_KEY_QUOTE;

  readonly expiredHint = QUOTE_EXPIRED_HINT;

  readonly QuoteStatus = QuoteStatus;
  readonly depositPercent = Math.round(DEPOSIT_FACTOR * 100);
  readonly isDesignService = isDesignService;

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const id = params.get('id');
        if (!id) {
          this.notFound = true;
          this.loading = false;
          this.cdr.markForCheck();
          return;
        }
        this.loadQuote(id);
      });

    this.realtime.bindSmartReload(
      this.destroyRef,
      ['dashboard'],
      () => {
        const id = this.route.snapshot.paramMap.get('id');
        if (id) this.loadQuote(id);
      },
    );
  }

  get editable(): boolean {
    return this.quote ? isQuoteEditable(this.quote.status) : false;
  }

  /**
   * Misma transición que desktop vía «Guardar borrador» del formulario
   * (updateQuote con status BORRADOR) cuando el presupuesto está Enviado.
   * Un Rechazado también vuelve a borrador; un Cancelado, no (2026-12-13).
   */
  get canReturnToDraft(): boolean {
    return (
      this.quote?.status === QuoteStatus.ENVIADO ||
      this.quote?.status === QuoteStatus.RECHAZADO
    );
  }

  /** Borrador vacío: no se puede exportar, enviar ni aceptar. */
  get hasNoLines(): boolean {
    return !!this.quote && !this.quote.items?.length;
  }

  readonly noLinesHint =
    'Sin líneas todavía — editá el borrador para agregarlas';

  /** Pasar a Enviado o Aceptado exige al menos una línea. */
  statusNeedsLines(status: QuoteStatus): boolean {
    return (
      this.hasNoLines &&
      (status === QuoteStatus.ENVIADO || status === QuoteStatus.ACEPTADO)
    );
  }

  get expired(): boolean {
    return !!this.quote && isQuoteExpired(this.quote);
  }

  /** Clase del badge desktop: «Vencido» usa el estilo de rechazado. */
  get statusBadgeClass(): string {
    return this.expired ? 'rechazado' : (this.quote?.status ?? '');
  }

  get statusLabel(): string {
    return this.quote ? quoteStatusLabelFor(this.quote) : '';
  }

  /** Aceptar bloqueado: sin líneas o vencido. */
  acceptBlocked(status: QuoteStatus): boolean {
    return (
      this.statusNeedsLines(status) ||
      (status === QuoteStatus.ACEPTADO && this.expired)
    );
  }

  statusBlockedHint(status: QuoteStatus): string | null {
    if (this.statusNeedsLines(status)) return this.noLinesHint;
    if (status === QuoteStatus.ACEPTADO && this.expired) return this.expiredHint;
    return null;
  }

  get whatsappHref(): string {
    return this.quote ? quoteWhatsAppUrl(this.quote, this.customerPhone) : '';
  }

  get canShare(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      !this.hasNoLines
    );
  }

  openWhatsApp(): void {
    if (!this.quote || this.hasNoLines) return;
    window.open(this.whatsappHref, '_blank', 'noopener');
  }

  shareQuote(): void {
    if (!this.quote || !this.canShare) return;
    void navigator
      .share({
        title: `Presupuesto ${this.quote.id}`,
        text: buildQuoteShareText(this.quote),
      })
      .catch(() => undefined);
  }

  /** Extiende la validez (la emisión pasa a hoy). */
  renewQuote(): void {
    if (!this.quote || this.renewing) return;
    this.renewing = true;
    this.cdr.markForCheck();
    this.quotesService.renewQuote(this.quote.id).subscribe({
      next: (updated) => {
        this.quote = updated;
        this.renewing = false;
        this.closeMobileActions();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.renewing = false;
        this.cdr.markForCheck();
        this.formDialogs
          .openConfirm({
            title: 'No se pudo renovar',
            message: extractApiErrorMessage(err, 'No se pudo renovar el presupuesto'),
            confirmLabel: 'Entendido',
            alertOnly: true,
          })
          .subscribe();
      },
    });
  }

  get canGenerateOrder(): boolean {
    return this.quote
      ? canGenerateOrderFromQuote(this.quote.status) && !this.quote.orderId
      : false;
  }

  get generateOrderLabel(): string {
    if (this.quote?.status === QuoteStatus.ACEPTADO && this.quote.orderId) {
      return 'Ver pedido';
    }
    return 'Generar pedido';
  }

  get quoteValidityLabel(): string {
    return formatQuoteValidityLabel(this.quote?.quotedAt);
  }

  get mobileValidityLabel(): string {
    if (!this.quote) return '';
    // Artboard: «Válido hasta 15/11/2026».
    return quoteValidUntilNumeric(this.quote.quotedAt);
  }

  get statusPillClass(): string {
    return this.quote
      ? quoteStatusPillClass(this.quote.status, this.expired)
      : 'm-pill';
  }

  get salesChannelPill(): string | null {
    if (!this.quote?.salesChannel) return null;
    const label = salesChannelLabel(this.quote.salesChannel);
    return label ? `Canal: ${label}` : null;
  }

  get wholesalePill(): string | null {
    if (!this.quote?.wholesaleApplied) return null;
    const percent = this.wholesalePercentFromItems();
    if (percent != null && percent > 0) return `Mayorista −${percent}%`;
    return 'Mayorista';
  }

  get quoteSubtotal(): number {
    return this.quote ? calculateOrderSubtotal(this.quote.items) : 0;
  }

  get quoteDiscount(): number {
    if (!this.quote) return 0;
    return calculateOrderDiscount(
      this.quote.items,
      this.quote.discountPercent,
      this.quote.discountAmount,
    );
  }

  get discountLabel(): string {
    if (!this.quote) return 'Descuento';
    if (this.quote.wholesaleApplied) {
      const percent = this.wholesalePercentFromItems();
      if (percent != null && percent > 0) {
        return `Descuento mayorista`;
      }
    }
    const percent = this.quote.discountPercent ?? 0;
    if (percent > 0) {
      const formatted = percent.toLocaleString('es-AR', {
        maximumFractionDigits: 2,
      });
      return `Descuento ${formatted}%`;
    }
    return 'Descuento';
  }

  get depositAmount(): number {
    return this.quote ? Math.round(this.quote.total * DEPOSIT_FACTOR) : 0;
  }

  /** Subtotal, descuento, ganancia final y total (§16.6). */
  get profitSummary(): DocumentProfitSummary {
    return documentProfitSummary(this.quote?.items ?? [], {
      discount: this.quoteDiscount,
    });
  }

  get estimatedProfit(): number {
    return this.profitSummary.finalProfit;
  }

  lineProfitOf(item: QuoteItem): LineProfit {
    return lineProfit(item);
  }

  lineCostOf(item: QuoteItem): number {
    return lineCost(item);
  }

  linePercentEditable(item: QuoteItem): boolean {
    return isLinePercentEditable(item);
  }

  lineSaving = false;

  onLinePercent(item: QuoteItem, percent: number | null): void {
    if (percent === null) return;
    this.saveLineChange({ item, next: applyLinePercent(item, percent) });
  }

  onLineTotal(item: QuoteItem, total: number | null): void {
    if (total === null) return;
    this.saveLineChange({ item, next: applyLineTotal(item, total) });
  }

  saveLineChange(change: QuoteLineEdit): void {
    const quote = this.quote;
    if (!quote || this.lineSaving || !this.editable) return;
    const { item, next } = change;
    const index = quote.items.indexOf(item);
    if (index < 0 || lineProfit(next).total === lineProfit(item).total) return;

    const merged = quote.items.map((row, i) => (i === index ? next : row));
    const discount = calculateOrderDiscount(
      merged,
      quote.discountPercent,
      quote.discountAmount,
    );
    const total = documentProfitSummary(merged, { discount }).total;
    const payload = orderItemsToPayload(merged);

    // Venta a pérdida (§16.5): confirma y da un motivo; mismo patrón del formulario.
    const loss = detectLossSale(merged, total);
    if (!loss.isLoss) {
      this.persistLines(quote.id, payload);
      return;
    }
    const sameLossSet =
      !!quote.lossReason &&
      lossSaleSignature(detectLossSale(quote.items, quote.total)) ===
        lossSaleSignature(loss);
    if (sameLossSet) {
      this.persistLines(quote.id, payload, {
        lossReason: quote.lossReason!,
        lossReasonNote: quote.lossReasonNote,
      });
      return;
    }
    this.formDialogs
      .openLossSale({
        lines: loss.lines,
        profit: loss.profit,
        profitNegative: loss.profitNegative,
        lossReason: quote.lossReason,
        lossReasonNote: quote.lossReasonNote,
        confirmLabel: 'Guardar igual',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result) this.persistLines(quote.id, payload, result);
      });
  }

  private persistLines(
    quoteId: string,
    items: ReturnType<typeof orderItemsToPayload>,
    lossFields?: { lossReason: string; lossReasonNote?: string },
  ): void {
    this.lineSaving = true;
    this.cdr.markForCheck();
    this.quotesService
      .updateQuote(quoteId, {
        items,
        ...(lossFields
          ? {
              lossReason: lossFields.lossReason,
              ...(lossFields.lossReasonNote
                ? { lossReasonNote: lossFields.lossReasonNote }
                : {}),
            }
          : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.lineSaving = false;
          this.loadQuote(quoteId);
        },
        error: (err) => {
          this.lineSaving = false;
          this.cdr.markForCheck();
          alert(extractApiErrorMessage(err, 'No se pudo guardar la línea'));
        },
      });
  }

  get mobileTotalRows(): MobileTotalRow[] {
    if (!this.quote) return [];
    const rows: MobileTotalRow[] = [
      {
        label: 'Subtotal',
        value: this.currencyArs.transform(this.quoteSubtotal),
      },
    ];
    if (this.quoteDiscount > 0) {
      rows.push({
        label: this.discountLabel,
        value: `−${this.currencyArs.transform(this.quoteDiscount)}`,
        tone: 'danger',
      });
    }
    const summary = this.profitSummary;
    const percentLabel =
      summary.finalPercent !== null
        ? ` (${summary.finalPercent.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %)`
        : '';
    rows.push(
      {
        label: `Ganancia final${percentLabel}`,
        value: this.quoteHasLoadedCost
          ? this.currencyArs.transform(summary.finalProfit)
          : 'Sin costo cargado',
        tone: this.quoteHasLoadedCost
          ? summary.finalProfit >= 0
            ? 'success'
            : 'danger'
          : 'default',
      },
      {
        label: 'Total',
        value: this.currencyArs.transform(this.quote.total),
        tone: 'emphasis',
        strong: true,
      },
      {
        label: `Seña sugerida ${this.depositPercent} %`,
        value: this.currencyArs.transform(this.depositAmount),
        labelHint: true,
      },
    );
    return rows;
  }

  /** Hay al menos una línea propia con unitCost > 0. */
  get quoteHasLoadedCost(): boolean {
    if (!this.quote) return false;
    return this.quote.items.some((item) => {
      return (Number(item.unitCost) || 0) > 0;
    });
  }

  /** Exportar siempre; CTA primario según desktop. */
  get showMobileDock(): boolean {
    return !!this.quote;
  }

  get showMobileAccept(): boolean {
    if (!this.quote) return false;
    if (this.quote.orderId) return false;
    return this.canGenerateOrder || this.editable;
  }

  get mobileAcceptLabel(): string {
    if (this.canGenerateOrder) return 'Aceptar y crear pedido';
    return 'Aceptar y crear pedido';
  }

  get mobileDockActions(): MobileDockAction[] {
    if (!this.quote) return [];
    const share = this.canShare;
    const actions: MobileDockAction[] = [
      {
        id: 'pdf',
        label: share ? 'PDF' : 'Exportar PDF',
        ariaLabel: 'Exportar PDF',
        kind: 'secondary',
        disabled: this.hasNoLines,
      },
    ];
    if (share) {
      actions.push({ id: 'share', label: 'Compartir', kind: 'secondary' });
    }
    if (this.quote.orderId) {
      actions.push({ id: 'view-order', label: 'Ver pedido', kind: 'primary' });
    } else {
      // WhatsApp es la acción principal; aceptar vive en el selector de estado y en «Más acciones».
      actions.push({
        id: 'whatsapp',
        label: 'WhatsApp',
        ariaLabel: 'Enviar por WhatsApp',
        kind: 'primary',
        disabled: this.hasNoLines,
      });
    }
    return actions;
  }

  onMobileDockAction(id: string): void {
    if (id === 'pdf') {
      this.generateDocument();
      return;
    }
    if (id === 'whatsapp') {
      this.openWhatsApp();
      return;
    }
    if (id === 'share') {
      this.shareQuote();
      return;
    }
    if (id === 'view-order' && this.quote?.orderId) {
      void this.router.navigate(['/pedidos', this.quote.orderId]);
      return;
    }
    if (id === 'accept') {
      this.onMobileAccept();
    }
  }

  /** Opciones del selector de estado (actual + transiciones, sin cancelado). */
  mobileStatusOptions(): Array<{ status: QuoteStatus; label: string }> {
    if (!this.quote || !this.editable) return [];
    const current = this.quote.status;
    const allowed = new Set<QuoteStatus>([
      current,
      ...this.statusActions()
        .map((a) => a.status)
        .filter((s) => s !== QuoteStatus.CANCELADO),
    ]);
    const order = [
      QuoteStatus.BORRADOR,
      QuoteStatus.ENVIADO,
      QuoteStatus.ACEPTADO,
      QuoteStatus.RECHAZADO,
    ];
    return order
      .filter((status) => allowed.has(status))
      .map((status) => ({
        status,
        label: QUOTE_STATUS_LABELS[status],
      }));
  }

  statusActions(): Array<{ status: QuoteStatus; label: string }> {
    if (!this.quote || !this.editable) return [];
    return (
      [
        QuoteStatus.ENVIADO,
        QuoteStatus.ACEPTADO,
        QuoteStatus.RECHAZADO,
        QuoteStatus.CANCELADO,
      ] as const
    )
      .filter((status) => status !== this.quote!.status)
      .map((status) => ({
        status,
        label: QUOTE_STATUS_LABELS[status],
      }));
  }

  lineSubtotal(item: QuoteItem): number {
    return calculateLinePriceTotal(item);
  }

  readonly wholesaleFloorNote = WHOLESALE_FLOOR_NOTE;

  lineWholesaleFloored(item: QuoteItem): boolean {
    return storedWholesaleFloorApplied(item);
  }

  lineHasListPrice(item: QuoteItem): boolean {
    return item.listUnitPrice != null && Number(item.listUnitPrice) > 0;
  }

  printUnitPrice(item: QuoteItem): number {
    return resolveLinePrintUnitPrice(item);
  }

  serviceLabel(item: QuoteItem): string {
    return serviceTypeLabel(item.serviceType);
  }

  openEdit(): void {
    if (!this.quote) return;
    this.formDialogs.openQuote(this.quote).subscribe((updated) => {
      if (updated) {
        this.quote = updated;
        this.cdr.markForCheck();
      }
    });
  }

  generateDocument(): void {
    if (!this.quote || this.hasNoLines) return;
    this.formDialogs.openQuoteDocumentExport(this.quote).subscribe();
  }

  generateComparativeDocument(): void {
    if (!this.quote || this.hasNoLines) return;
    this.formDialogs.openQuoteDocumentExport(this.quote, true).subscribe();
  }

  onMobileComparative(): void {
    this.closeMobileActions();
    this.generateComparativeDocument();
  }

  generateOrder(): void {
    if (!this.quote || !this.canGenerateOrder || this.generatingOrder) return;
    if (this.hasNoLines) return;

    const quote = this.quote;

    if (quote.orderId) {
      void this.router.navigate(['/pedidos', quote.orderId]);
      return;
    }

    if (quote.status !== QuoteStatus.ACEPTADO) return;

    this.generatingOrder = true;
    this.cdr.markForCheck();

    this.quotesService.createOrderFromQuote(quote.id).subscribe({
      next: (order) => {
        this.quote = { ...quote, orderId: order.id };
        this.generatingOrder = false;
        this.cdr.markForCheck();
        void this.router.navigate(['/pedidos', order.id]);
      },
      error: (err) => {
        this.generatingOrder = false;
        this.cdr.markForCheck();
        this.formDialogs
          .openConfirm({
            title: 'No se pudo generar el pedido',
            message: extractApiErrorMessage(err, 'No se pudo generar el pedido'),
            confirmLabel: 'Entendido',
            alertOnly: true,
          })
          .subscribe();
      },
    });
  }

  /** Dock: aceptar (si editable) o generar pedido (si ya aceptado). */
  onMobileAccept(): void {
    if (!this.quote) return;
    if (this.canGenerateOrder) {
      this.generateOrder();
      return;
    }
    if (this.editable && !this.expired) {
      this.updateStatus(QuoteStatus.ACEPTADO);
    }
  }

  updateStatus(status: QuoteStatus): void {
    if (!this.quote || this.statusLoading) return;
    if (status === this.quote.status) return;
    if (this.acceptBlocked(status)) return;
    if (status === QuoteStatus.ACEPTADO) {
      const createsProduct = this.quote.items.some((item) => !item.productId);
      const message = createsProduct
        ? 'Aceptar crea el pedido y, si la línea no tiene producto de catálogo, un producto sin publicar. ¿Seguir?'
        : 'Aceptar crea el pedido a partir de este presupuesto. ¿Seguir?';
      this.formDialogs
        .openConfirm({
          title: 'Aceptar presupuesto',
          message,
          confirmLabel: 'Aceptar',
        })
        .subscribe((confirmed) => {
          if (confirmed) this.applyStatus(status);
        });
      return;
    }
    this.applyStatus(status);
  }

  private applyStatus(status: QuoteStatus): void {
    if (!this.quote || this.statusLoading) return;
    this.statusLoading = true;
    this.cdr.markForCheck();

    this.quotesService.updateQuoteStatus(this.quote.id, status).subscribe({
      next: (updated) => {
        this.quote = updated;
        this.statusLoading = false;
        this.cdr.markForCheck();
        if (updated.orderId) {
          void this.router.navigate(['/pedidos', updated.orderId]);
        }
      },
      error: (err) => {
        this.statusLoading = false;
        this.cdr.markForCheck();
        this.formDialogs
          .openConfirm({
            title: 'No se pudo actualizar',
            message: extractApiErrorMessage(err, 'No se pudo actualizar el estado'),
            confirmLabel: 'Entendido',
            alertOnly: true,
          })
          .subscribe();
      },
    });
  }

  deleteQuote(): void {
    if (!this.quote || this.quote.status === QuoteStatus.ACEPTADO) return;
    this.formDialogs
      .openConfirm({
        title: 'Eliminar presupuesto',
        message: `¿Eliminar el presupuesto ${this.quote.id}?`,
        confirmLabel: 'Eliminar',
        confirmVariant: 'delete',
      })
      .subscribe((confirmed) => {
        if (!confirmed || !this.quote) return;
        this.quotesService.deleteQuote(this.quote.id).subscribe({
          next: () => void this.router.navigate(['/presupuestos']),
          error: (err) => {
            this.formDialogs
              .openConfirm({
                title: 'No se pudo eliminar',
                message: extractApiErrorMessage(err, 'No se pudo eliminar el presupuesto'),
                confirmLabel: 'Entendido',
                alertOnly: true,
              })
              .subscribe();
          },
        });
      });
  }

  openMobileActions(): void {
    this.mobileActionsOpen = true;
    this.cdr.markForCheck();
  }

  closeMobileActions(): void {
    if (!this.mobileActionsOpen) return;
    this.mobileActionsOpen = false;
    this.cdr.markForCheck();
  }

  onMobileEdit(): void {
    this.closeMobileActions();
    this.openEdit();
  }

  onMobileReturnToDraft(): void {
    this.closeMobileActions();
    this.updateStatus(QuoteStatus.BORRADOR);
  }

  onMobileCancelStatus(): void {
    this.closeMobileActions();
    this.updateStatus(QuoteStatus.CANCELADO);
  }

  onMobileDelete(): void {
    this.closeMobileActions();
    this.deleteQuote();
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.closeMobileActions();
  }

  private wholesalePercentFromItems(): number | null {
    if (!this.quote?.wholesaleApplied) return null;
    for (const item of this.quote.items) {
      const list = Number(item.listUnitPrice);
      const unit = Number(item.unitPrice);
      if (
        Number.isFinite(list) &&
        list > 0 &&
        Number.isFinite(unit) &&
        unit < list
      ) {
        return Math.round((1 - unit / list) * 100);
      }
    }
    return null;
  }

  private loadCustomerPhone(customerId: string | null): void {
    this.customerPhone = null;
    if (!customerId) return;
    this.customersService
      .getCustomer(customerId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (customer) => {
          this.customerPhone = customer.phone?.trim() || null;
          this.cdr.markForCheck();
        },
        error: () => undefined,
      });
  }

  private loadQuote(id: string): void {
    this.loading = true;
    this.cdr.markForCheck();
    this.quotesService
      .getQuote(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
      next: (quote) => {
        if (this.route.snapshot.paramMap.get('id') !== id) return;
        this.quote = quote;
        this.loadCustomerPhone(quote.customerId);
        this.loading = false;
        this.notFound = false;
        this.cdr.markForCheck();
      },
      error: () => {
        if (this.route.snapshot.paramMap.get('id') !== id) return;
        this.quote = null;
        this.loading = false;
        this.notFound = true;
        this.cdr.markForCheck();
      },
    });
  }
}
