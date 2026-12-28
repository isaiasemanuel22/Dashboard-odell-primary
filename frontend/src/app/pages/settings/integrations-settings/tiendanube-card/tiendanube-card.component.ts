import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostBinding,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  DbButtonComponent,
  DbPillGroupComponent,
  DbPillOption,
  DbStateMessageComponent,
} from '@general-components';
import { BreakpointService } from '../../../../core/services/breakpoint.service';
import { UserAccessService } from '../../../../core/services/user-access.service';
import { FormDialogService } from '../../../../modals/public-api';
import { CatalogFacade } from '../../../../store/catalog/catalog.facade';
import {
  TiendanubeImportResult,
  TiendanubeMissingProducts,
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
 * Muestra la conexión, compara precios a pedido y trae a Odell los productos
 * de la tienda que faltan (§29.6). La tienda no se modifica.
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

  private readonly formDialogs = inject(FormDialogService);
  private readonly catalog = inject(CatalogFacade);
  private destroyed = false;

  /** La importación es solo de administrador (§22). */
  readonly adminAccess = toSignal(inject(UserAccessService).adminAccess$, {
    initialValue: false,
  });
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

  missing: TiendanubeMissingProducts | null = null;
  missingLoading = false;
  missingError = '';

  confirming = false;
  importing = false;
  importResult: TiendanubeImportResult | null = null;
  importError = '';

  /** Con resultados a la vista, la tarjeta ocupa todo el ancho de la grilla. */
  @HostBinding('class.tn--wide')
  get wide(): boolean {
    return this.comparison !== null;
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    this.loadStatus();
  }

  get canUpdate(): boolean {
    const m = this.missing;
    return (
      !!m &&
      m.missing.length +
        m.toLink.length +
        (m.categoriesToCopy?.length ?? 0) +
        (m.toCategorize?.length ?? 0) >
        0
    );
  }

  get allInDashboard(): boolean {
    const m = this.missing;
    return (
      !!m &&
      !m.missing.length &&
      !m.toLink.length &&
      !m.waitingSizes.length &&
      !m.notImportable.length
    );
  }

  /** Lo único pendiente son los que esperan los talles. */
  get onlyWaitingSizes(): boolean {
    const m = this.missing;
    return (
      !!m?.waitingSizes.length &&
      !m.missing.length &&
      !m.toLink.length &&
      !m.notImportable.length
    );
  }

  /** «1 producto …» / «3 productos …». */
  products(count: number, singular: string, plural: string): string {
    return count === 1 ? `1 producto ${singular}` : `${count} productos ${plural}`;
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
          if (status.connected) this.loadMissing();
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

  loadMissing(): void {
    this.missingLoading = true;
    this.missingError = '';
    this.missing = null;
    this.tiendanube
      .missingProducts()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (missing) => {
          this.missing = missing;
          this.missingLoading = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.missingError = extractApiErrorMessage(
            err,
            'No se pudo revisar qué productos faltan',
          );
          this.missingLoading = false;
          this.cdr.markForCheck();
        },
      });
  }

  /** Pide confirmación y trae los productos que faltan. */
  update(): void {
    const missing = this.missing;
    if (!missing || !this.canUpdate || !this.adminAccess()) return;
    if (this.confirming || this.importing) return;
    this.confirming = true;
    this.formDialogs
      .openConfirm({
        title: 'Actualizar productos',
        message: this.confirmMessage(missing),
        confirmLabel: 'Actualizar',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        this.confirming = false;
        if (confirmed) this.runImport();
        this.cdr.markForCheck();
      });
  }

  private confirmMessage(missing: TiendanubeMissingProducts): string {
    const create = missing.missing.length;
    const link = missing.toLink.length;
    const parts: string[] = [];
    if (create) {
      parts.push(
        create === 1
          ? 'Se va a crear 1 producto en el dashboard, marcado «Falta completar costo».'
          : `Se van a crear ${create} productos en el dashboard, marcados «Falta completar costo».`,
      );
    }
    if (link) {
      parts.push(
        link === 1
          ? 'Se va a vincular 1 producto que ya está en el dashboard.'
          : `Se van a vincular ${link} productos que ya están en el dashboard.`,
      );
    }
    const categories = missing.categoriesToCopy?.length ?? 0;
    if (categories) {
      parts.push(
        categories === 1
          ? 'Se va a copiar 1 categoría de la tienda.'
          : `Se van a copiar ${categories} categorías de la tienda.`,
      );
    }
    const categorize = missing.toCategorize?.length ?? 0;
    if (categorize) {
      parts.push(
        categorize === 1
          ? '1 producto del dashboard va a recibir categoría.'
          : `${categorize} productos del dashboard van a recibir categoría.`,
      );
    }
    parts.push('La tienda no se modifica.');
    return parts.join(' ');
  }

  private runImport(): void {
    this.importing = true;
    this.importResult = null;
    this.importError = '';
    // Sin takeUntilDestroyed: si se sale de la pantalla, el servidor sigue
    // creando productos y el catálogo igual tiene que refrescarse.
    this.tiendanube.importProducts().subscribe({
      next: (result) => {
        this.importResult = result;
        this.afterImport();
      },
      error: (err) => {
        this.importError = extractApiErrorMessage(
          err,
          'No se pudo completar la actualización',
        );
        this.afterImport();
      },
    });
  }

  /** También tras un error: puede haber creado una parte antes de cortarse. */
  private afterImport(): void {
    this.importing = false;
    // Trae también las categorías nuevas.
    this.catalog.load(true);
    this.catalog.loadProducts({ all: true, refresh: true });
    this.catalog.loadAllProducts(true);
    if (this.destroyed) return;
    this.loadMissing();
    if (this.comparison) this.compare();
    this.cdr.markForCheck();
  }
}
