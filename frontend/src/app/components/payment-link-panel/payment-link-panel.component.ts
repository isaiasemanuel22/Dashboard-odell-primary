import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnChanges,
  OnInit,
  SimpleChanges,
  inject,
  input,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MercadoPagoService } from '../../core/services/mercado-pago.service';
import { MercadoPagoStatus, PaymentLink } from '../../core/models';
import { extractApiErrorMessage } from '../../shared/utils/api-error';
import { formatCurrencyArsExact } from '../../shared/utils/currency-ars.util';
import { KeepTypingDirective } from '../../shared/directives/keep-typing.directive';

/** Estado visible de un link: un pendiente con la fecha pasada ya está vencido. */
export type PaymentLinkView = 'pending' | 'paid' | 'expired' | 'cancelled';

const POLL_MS = 8000;

/**
 * Link de pago de Mercado Pago para un pedido o un presupuesto (§29.6).
 * El monto lo propone el padre (pedido: saldo; presupuesto: 50 % del total).
 */
@Component({
  selector: 'app-payment-link-panel',
  standalone: true,
  imports: [FormsModule, KeepTypingDirective],
  templateUrl: './payment-link-panel.component.html',
  styleUrl: './payment-link-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentLinkPanelComponent implements OnInit, OnChanges {
  private readonly mp = inject(MercadoPagoService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private timer: ReturnType<typeof setInterval> | null = null;

  readonly kind = input.required<'order' | 'quote'>();
  readonly refId = input.required<string>();
  /** Monto sugerido (se vuelve a proponer mientras el usuario no lo edite). */
  readonly suggestedAmount = input.required<number>();
  /** Tope: el saldo del pedido o el total del presupuesto. */
  readonly maxAmount = input.required<number>();
  /** Muestra «Es una seña» (el presupuesto siempre cobra seña). */
  readonly showDeposit = input(false);
  /** Se emite cuando un link pendiente pasa a pagado. */
  readonly paid = output<PaymentLink>();

  status: MercadoPagoStatus | null = null;
  statusFailed = false;
  links: PaymentLink[] = [];
  loading = true;
  amount: number | null = null;
  deposit = false;
  busy = false;
  error = '';
  copyNotice = '';
  private amountEdited = false;
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.stopPolling();
      if (this.copyTimer) clearTimeout(this.copyTimer);
    });
  }

  ngOnInit(): void {
    this.deposit = !this.showDeposit();
    this.mp.status().subscribe({
      next: (status) => {
        this.status = status;
        this.cdr.markForCheck();
      },
      error: () => {
        this.statusFailed = true;
        this.cdr.markForCheck();
      },
    });
    this.reload();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['suggestedAmount'] && !this.amountEdited) {
      this.amount = this.round(this.suggestedAmount());
    }
    if (changes['refId'] && !changes['refId'].firstChange) this.reload();
  }

  get connected(): boolean {
    return !!this.status?.connected;
  }

  get missingEnv(): string[] {
    const s = this.status;
    if (!s) return [];
    const missing: string[] = [];
    if (!s.accessTokenConfigured) missing.push('MP_ACCESS_TOKEN');
    if (!s.webhookSecretConfigured) missing.push('MP_WEBHOOK_SECRET');
    return missing;
  }

  get offHint(): string {
    const missing = this.missingEnv.length
      ? ` (falta ${this.missingEnv.join(' y ')})`
      : '';
    return `Mercado Pago no está conectado${missing}. Se configura en Ajustes → Integraciones.`;
  }

  get active(): PaymentLink | null {
    return this.links.find((l) => this.view(l) === 'pending') ?? null;
  }

  get history(): PaymentLink[] {
    return this.links.filter((l) => this.view(l) !== 'pending');
  }

  get amountValid(): boolean {
    const a = this.amount;
    return (
      a !== null &&
      Number.isFinite(a) &&
      a >= 1 &&
      a <= this.maxAmount() + 0.001
    );
  }

  get canGenerate(): boolean {
    return this.connected && !this.busy && this.amountValid;
  }

  view(link: PaymentLink): PaymentLinkView {
    if (
      link.status === 'pending' &&
      new Date(link.expiresAt).getTime() < Date.now()
    ) {
      return 'expired';
    }
    return link.status;
  }

  viewLabel(link: PaymentLink): string {
    switch (this.view(link)) {
      case 'paid':
        return 'Pagado';
      case 'expired':
        return 'Vencido';
      case 'cancelled':
        return 'Anulado';
      default:
        return 'Pendiente';
    }
  }

  money(value: number): string {
    return formatCurrencyArsExact(value);
  }

  dateLabel(iso: string): string {
    return new Date(iso).toLocaleDateString('es-AR', {
      day: '2-digit',
      month: 'short',
    });
  }

  onAmountChange(value: number | string | null): void {
    this.amountEdited = true;
    this.amount =
      value === null || value === '' || !Number.isFinite(Number(value))
        ? null
        : Number(value);
  }

  generate(): void {
    if (!this.canGenerate || this.amount === null) return;
    this.busy = true;
    this.error = '';
    this.mp
      .createLink({
        kind: this.kind(),
        refId: this.refId(),
        amount: this.round(this.amount),
        deposit: this.showDeposit() ? this.deposit : true,
      })
      .subscribe({
        next: () => {
          this.busy = false;
          this.reload();
        },
        error: (err) => {
          this.busy = false;
          this.error = extractApiErrorMessage(
            err,
            'No se pudo generar el link de pago',
          );
          this.reload();
        },
      });
  }

  cancel(link: PaymentLink): void {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.mp.cancelLink(link.id).subscribe({
      next: () => {
        this.busy = false;
        this.reload();
      },
      error: (err) => {
        this.busy = false;
        this.error = extractApiErrorMessage(
          err,
          'No se pudo anular el link de pago',
        );
        this.cdr.markForCheck();
      },
    });
  }

  copy(link: PaymentLink): void {
    if (!link.url) return;
    try {
      void navigator.clipboard.writeText(link.url).then(
        () => this.flash('Link copiado'),
        () => this.flash('No se pudo copiar'),
      );
    } catch {
      this.flash('No se pudo copiar');
    }
  }

  private reload(): void {
    this.mp.listLinks(this.kind(), this.refId()).subscribe({
      next: (links) => {
        const hadPending = this.active;
        this.links = links;
        this.loading = false;
        if (hadPending) {
          const now = links.find((l) => l.id === hadPending.id);
          if (now?.status === 'paid') this.paid.emit(now);
        }
        this.syncPolling();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.loading = false;
        this.error = extractApiErrorMessage(
          err,
          'No se pudieron leer los links de pago',
        );
        this.cdr.markForCheck();
      },
    });
  }

  private syncPolling(): void {
    if (this.active && !this.timer) {
      this.timer = setInterval(() => this.reload(), POLL_MS);
    } else if (!this.active) {
      this.stopPolling();
    }
  }

  private stopPolling(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private flash(text: string): void {
    this.copyNotice = text;
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.copyNotice = '';
      this.copyTimer = null;
      this.cdr.markForCheck();
    }, 3000);
    this.cdr.markForCheck();
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
