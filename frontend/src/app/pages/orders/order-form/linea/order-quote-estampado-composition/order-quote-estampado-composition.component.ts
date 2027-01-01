import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  GeneralSettings,
  ImpresoWithCost,
  OrderLineDraft,
  Product,
  ServiceProfitMargins,
  Supply,
} from '../../../../../core/models';
import { ImpresosService } from '../../../../../core/services/impresos.service';
import { ProductCostCalculationService } from '../../../../../core/services/product-cost-calculation.service';
import { SuppliesService } from '../../../../../core/services/settings.service';
import { SettingsFacade } from '../../../../../store/settings/settings.facade';
import { OrderQuoteErrorMarginComponent } from '../../../../../components/order-quote-error-margin/order-quote-error-margin.component';
import { OrderQuoteEstampadoPressComponent } from '../../../../../components/order-quote-estampado-press/order-quote-estampado-press.component';
import { OrderQuoteEstampadoPrintsComponent } from '../../../../../components/order-quote-estampado-prints/order-quote-estampado-prints.component';
import { OrderQuoteEstampadoSuppliesComponent } from '../../../../../components/order-quote-estampado-supplies/order-quote-estampado-supplies.component';
import { OrderQuoteLaborComponent } from '../../../../../components/order-quote-labor/order-quote-labor.component';
import { isOrderQuoteCatalogLocked } from '../../../../../components/order-quote-composition.util';
import { clampErrorMarginPercent } from '../../../../../shared/utils/supply-line-value.util';
import {
  OrderQuoteEstampadoCosts,
  orderLineEstampadoCosts,
  orderLineProcessMargin,
} from '../../../../../components/order-line-cost.util';

@Component({
  selector: 'app-order-quote-estampado-composition',
  standalone: true,
  imports: [
    OrderQuoteEstampadoPrintsComponent,
    OrderQuoteEstampadoSuppliesComponent,
    OrderQuoteEstampadoPressComponent,
    OrderQuoteLaborComponent,
    OrderQuoteErrorMarginComponent,
  ],
  templateUrl: './order-quote-estampado-composition.component.html',
  styleUrl: './order-quote-estampado-composition.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderQuoteEstampadoCompositionComponent implements OnInit {
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly impresosService = inject(ImpresosService);
  private readonly suppliesService = inject(SuppliesService);
  private readonly costCalculator = inject(ProductCostCalculationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) line!: OrderLineDraft;
  @Input() product: Product | null = null;
  @Input({ required: true }) lineIndex!: number;
  /** Los de la línea: al cambiar por el talle elegido avisan que hay que redibujar (OnPush). */
  @Input() supplyLines: OrderLineDraft['estampadoSupplies'];
  /** % del proceso elegido en el formulario de producto (§16.6). */
  @Input() processMarginPercent: number | null = null;
  @Output() changed = new EventEmitter<void>();

  private generalSettings: GeneralSettings | null = null;
  private profitMargins: ServiceProfitMargins | null = null;
  private impresos: ImpresoWithCost[] = [];
  private supplies: Supply[] = [];

  ngOnInit(): void {
    this.settingsFacade.profitMargins$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((margins) => {
        this.profitMargins = margins;
        this.cdr.markForCheck();
      });
    this.settingsFacade
      .watchUntilDestroyed(this.destroyRef)
      .subscribe((settings) => {
        this.generalSettings = settings;
        this.cdr.markForCheck();
      });
    this.impresosService
      .getImpresos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => {
        this.impresos = items;
        this.cdr.markForCheck();
      });
    this.suppliesService
      .watchSupplies()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => {
        this.supplies = items;
        this.cdr.markForCheck();
      });
  }

  get marginPercent(): number | null {
    return orderLineProcessMargin(
      this.line,
      this.product,
      this.profitMargins,
      this.processMarginPercent,
    );
  }

  get catalogLocked(): boolean {
    return isOrderQuoteCatalogLocked(this.line);
  }

  get errorMarginPercent(): number {
    return clampErrorMarginPercent(
      this.generalSettings?.errorMarginPercent ?? 0,
    );
  }

  get errorMarginMeta(): string {
    if (!this.generalSettings) return 'Cargando Ajustes…';
    if ((this.costs?.supplies ?? 0) > 0) {
      return `${this.errorMarginPercent}% sobre impresos, plancha e insumos`;
    }
    return `${this.errorMarginPercent}% sobre impresos y plancha`;
  }

  get costs(): OrderQuoteEstampadoCosts {
    return orderLineEstampadoCosts(this.line, {
      calculator: this.costCalculator,
      settings: this.generalSettings,
      supplies: this.supplies,
      impresos: this.impresos,
    });
  }

  /** Valor del packaging de la línea (cantidad × precio unitario). */
  get packagingCost(): number {
    return this.costCalculator.supplyLinesValue(
      this.line.packagingSupplies,
      this.supplies,
    );
  }

  onChildChanged(): void {
    this.changed.emit();
    this.cdr.markForCheck();
  }
}
