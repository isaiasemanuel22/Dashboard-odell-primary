import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostBinding,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  DbButtonComponent,
  DbPillGroupComponent,
  DbPillOption,
  DbStateMessageComponent,
} from '@general-components';
import { BreakpointService } from '../../../../core/services/breakpoint.service';
import {
  TiendanubePriceComparison,
  TiendanubePriceRow,
  TiendanubePriceStatus,
  TiendanubeService,
  TiendanubeStatus,
} from '../../../../core/services/tiendanube.service';
import { extractApiErrorMessage } from '../../../../shared/utils/api-error';
import { formatCurrencyArsExact } from '../../../../shared/utils/currency-ars.util';

type PillTone = 'ok' | 'warn' | 'danger' | 'neutral';

const ROW_STATUS: Record<
  TiendanubePriceStatus,
  { label: string; filter: string; tone: PillTone }
> = {
  different: { label: 'Distinto', filter: 'Distintos', tone: 'danger' },
  equal: { label: 'Coincide', filter: 'Coinciden', tone: 'ok' },
  no_price: { label: 'Sin precio', filter: 'Sin precio', tone: 'warn' },
  only_odell: { label: 'Solo en Odell', filter: 'Solo en Odell', tone: 'neutral' },
  only_store: { label: 'Solo en la tienda', filter: 'Solo en la tienda', tone: 'neutral' },
  ambiguous: { label: 'Nombre repetido', filter: 'Nombre repetido', tone: 'warn' },
};

const STATUS_ORDER = Object.keys(ROW_STATUS) as TiendanubePriceStatus[];

/**
 * Tarjeta Tiendanube de Ajustes → Integraciones (§29.1), escritorio y mobile.
 * Solo lectura: muestra la conexión y compara precios a pedido.
 */
@Component({
  selector: 'app-tiendanube-card',
  standalone: true,
  imports: [DbButtonComponent, DbPillGroupComponent, DbStateMessageComponent],
  templateUrl: './tiendanube-card.component.html',
  styleUrl: './tiendanube-card.component.scss',
})
export class TiendanubeCardComponent implements OnInit {
  private readonly tiendanube = inject(TiendanubeService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly isMobile = inject(BreakpointService).isMobile;
  readonly rowStatus = ROW_STATUS;

  status: TiendanubeStatus | null = null;
  statusLoading = true;
  statusError = '';

  comparison: TiendanubePriceComparison | null = null;
  comparing = false;
  compareError = '';
  filter: TiendanubePriceStatus = 'different';
  filterOptions: DbPillOption<TiendanubePriceStatus>[] = [];

  /** Con resultados a la vista, la tarjeta ocupa todo el ancho de la grilla. */
  @HostBinding('class.tn--wide')
  get wide(): boolean {
    return this.comparison !== null;
  }

  ngOnInit(): void {
    this.loadStatus();
  }

  get connected(): boolean {
    return this.status?.connected === true;
  }

  get pill(): { label: string; tone: PillTone } {
    if (this.statusLoading) return { label: 'Verificando…', tone: 'neutral' };
    return this.connected
      ? { label: 'Conectada', tone: 'ok' }
      : { label: 'Sin conectar', tone: 'warn' };
  }

  get detail(): string {
    return (this.connected && this.status?.storeName) || 'Tu tienda online';
  }

  /** Variables que faltan cargar en el servidor. */
  get missingConfig(): string {
    const status = this.status;
    if (!status || status.connected) return '';
    return [
      status.tokenConfigured ? '' : 'TIENDANUBE_ACCESS_TOKEN',
      status.storeIdConfigured ? '' : 'TIENDANUBE_STORE_ID',
    ]
      .filter(Boolean)
      .join(' y ');
  }

  get connectionError(): string {
    if (this.statusError) return this.statusError;
    if (!this.status || this.connected || this.missingConfig) return '';
    return this.status.error || 'No se pudo conectar con Tiendanube';
  }

  get visibleRows(): TiendanubePriceRow[] {
    return this.comparison?.rows.filter((r) => r.status === this.filter) ?? [];
  }

  count(status: TiendanubePriceStatus): number {
    return this.comparison?.rows.filter((r) => r.status === status).length ?? 0;
  }

  price(value: number | null): string {
    return value === null ? '—' : formatCurrencyArsExact(value);
  }

  difference(row: TiendanubePriceRow): string {
    const value = row.difference;
    return `${value !== null && value > 0 ? '+' : ''}${this.price(value)}`;
  }

  storePrice(row: TiendanubePriceRow): string {
    const { storePriceMin: min, storePriceMax: max } = row;
    if (min === null || max === null || min === max) {
      return this.price(min ?? max);
    }
    return `${this.price(min)} a ${this.price(max)}`;
  }

  loadStatus(): void {
    this.statusLoading = true;
    this.statusError = '';
    this.tiendanube
      .status()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          this.status = status;
          this.statusLoading = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.status = null;
          this.statusError = extractApiErrorMessage(
            err,
            'No se pudo leer la conexión con Tiendanube',
          );
          this.statusLoading = false;
          this.cdr.markForCheck();
        },
      });
  }

  compare(): void {
    if (!this.connected || this.comparing) return;
    this.comparing = true;
    this.compareError = '';
    this.comparison = null;
    this.tiendanube
      .priceComparison()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (comparison) => {
          this.comparison = comparison;
          this.comparing = false;
          this.filter = 'different';
          this.filterOptions = STATUS_ORDER.map((value) => ({
            value,
            label: `${ROW_STATUS[value].filter} (${this.count(value)})`,
          }));
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.compareError = extractApiErrorMessage(
            err,
            'No se pudieron comparar los precios',
          );
          this.comparing = false;
          this.cdr.markForCheck();
        },
      });
  }
}
