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
import { FormsModule } from '@angular/forms';
import {
  CostBreakdown,
  GeneralSettings,
  MachineProfileRole,
  OrderLineDraft,
  Product,
  ProductType,
  Supply,
} from '../../core/models';
import {
  ProductCostCalculationService,
  ResinCostParts,
} from '../../core/services/product-cost-calculation.service';
import { SuppliesService } from '../../core/services/settings.service';
import { DbDurationComponent } from '../dashboard-form/db-duration/db-duration.component';
import { CostWithMarginComponent } from '../cost-with-margin/cost-with-margin.component';
import {
  getMachineProfilesForProductType,
  selectPrintProfileForCost,
} from '../../shared/utils/machine-profile.util';
import { formatDuration } from '../../shared/utils/duration.util';
import { isResinQuoteLine } from '../../shared/utils/order-fdm-quote.util';
import { SettingsFacade } from '../../store/settings/settings.facade';
import {
  formatOrderQuoteMoney,
  isOrderQuoteCatalogLocked,
} from '../order-quote-composition.util';
import {
  OrderLineCostContext,
  orderLine3dBreakdown,
  orderLineResinParts,
  resolveLinePreferredPrinterId,
} from '../order-line-cost.util';

@Component({
  selector: 'app-order-quote-print',
  standalone: true,
  imports: [FormsModule, DbDurationComponent, CostWithMarginComponent],
  templateUrl: './order-quote-print.component.html',
  styleUrl: './order-quote-print.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderQuotePrintComponent implements OnInit {
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly suppliesService = inject(SuppliesService);
  private readonly costCalculator = inject(ProductCostCalculationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) line!: OrderLineDraft;
  @Input() product: Product | null = null;
  /** Elegida en el formulario de producto; si falta, la del producto. */
  @Input() preferredPrinterId: string | null = null;
  @Input({ required: true }) lineIndex!: number;
  /** % de margen del proceso, para el importe «Con margen». */
  @Input() marginPercent: number | null = null;
  /** Preferida del formulario de producto (si no hay `product` cargado). */
  @Output() changed = new EventEmitter<void>();

  private generalSettings: GeneralSettings | null = null;
  private supplies: Supply[] = [];

  ngOnInit(): void {
    this.settingsFacade
      .watchUntilDestroyed(this.destroyRef)
      .subscribe((settings) => {
        this.generalSettings = settings;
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

  get catalogLocked(): boolean {
    return isOrderQuoteCatalogLocked(this.line);
  }

  get isResin(): boolean {
    return isResinQuoteLine(this.line, this.product ?? undefined);
  }

  get printCost(): number {
    if (this.isResin) {
      return this.resinCostParts()?.printCost ?? 0;
    }
    const breakdown = this.fdmBreakdown();
    return breakdown ? breakdown.energyCost + breakdown.machineCost : 0;
  }

  get printSummary(): string {
    const hours = Number(this.line.printTimeHours) || 0;
    const productType = this.isResin ? ProductType.RESINA : ProductType.FDM;
    const profile = this.machineProfile(productType, MachineProfileRole.PRINT);
    const parts = [
      profile?.name ?? (this.isResin ? 'Impresora resina' : 'Impresora'),
      formatDuration(hours),
    ];
    if (this.isResin) {
      const resin = this.resinCostParts();
      if (resin) {
        parts.push(
          `luz ${formatOrderQuoteMoney(resin.printEnergyCost)} + máquina ${formatOrderQuoteMoney(resin.printMachineCost)}`,
        );
      }
    } else {
      const breakdown = this.fdmBreakdown();
      if (breakdown) {
        parts.push(
          `luz ${formatOrderQuoteMoney(breakdown.energyCost)} + máquina ${formatOrderQuoteMoney(breakdown.machineCost)}`,
        );
      }
    }
    return parts.join(' · ');
  }

  onPrintHoursChange(raw: number | null): void {
    this.line.printTimeHours = Math.max(0, Number(raw) || 0);
    this.changed.emit();
    this.cdr.markForCheck();
  }

  private machineProfile(productType: ProductType, role: MachineProfileRole) {
    if (!this.generalSettings) return undefined;
    if (role === MachineProfileRole.PRINT) {
      return selectPrintProfileForCost(
        this.generalSettings,
        productType,
        resolveLinePreferredPrinterId(this.product, this.preferredPrinterId),
      );
    }
    return getMachineProfilesForProductType(
      this.generalSettings,
      productType,
    ).find((profile) => profile.role === role);
  }

  private resinCostParts(): ResinCostParts | null {
    return orderLineResinParts(this.line, this.product, this.costContext);
  }

  private fdmBreakdown(): CostBreakdown | null {
    return orderLine3dBreakdown(
      this.line,
      this.product,
      this.costContext,
      this.preferredPrinterId,
    );
  }

  private get costContext(): OrderLineCostContext {
    return {
      calculator: this.costCalculator,
      settings: this.generalSettings,
      supplies: this.supplies,
    };
  }
}
