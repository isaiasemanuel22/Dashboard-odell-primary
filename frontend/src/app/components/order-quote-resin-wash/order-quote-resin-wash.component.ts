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
import { DbInputComponent } from '../dashboard-form/db-input/db-input.component';
import { CostWithMarginComponent } from '../cost-with-margin/cost-with-margin.component';
import { getMachineProfilesForProductType } from '../../shared/utils/machine-profile.util';
import { isResinQuoteLine } from '../../shared/utils/order-fdm-quote.util';
import { SettingsFacade } from '../../store/settings/settings.facade';
import {
  formatOrderQuoteNumber,
  isOrderQuoteCatalogLocked,
  resolveOrderQuoteWashMinutes,
} from '../order-quote-composition.util';
import { orderLineResinParts } from '../order-line-cost.util';

@Component({
  selector: 'app-order-quote-resin-wash',
  standalone: true,
  imports: [FormsModule, DbInputComponent, CostWithMarginComponent],
  templateUrl: './order-quote-resin-wash.component.html',
  styleUrl: './order-quote-resin-wash.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderQuoteResinWashComponent implements OnInit {
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly suppliesService = inject(SuppliesService);
  private readonly costCalculator = inject(ProductCostCalculationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) line!: OrderLineDraft;
  @Input() product: Product | null = null;
  @Input({ required: true }) lineIndex!: number;
  /** % de margen del proceso, para el importe «Con margen». */
  @Input() marginPercent: number | null = null;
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

  get visible(): boolean {
    return isResinQuoteLine(this.line, this.product ?? undefined);
  }

  get catalogLocked(): boolean {
    return isOrderQuoteCatalogLocked(this.line);
  }

  get washMinutes(): number {
    return resolveOrderQuoteWashMinutes(this.line, this.product);
  }

  get washSummary(): string {
    const minutes = this.washMinutes;
    const profile = this.machineProfile(MachineProfileRole.WASH);
    return `${profile?.name ?? 'Lavadora'} · ${formatOrderQuoteNumber(minutes)} min`;
  }

  get washMachineCost(): number {
    return this.resinCostParts()?.washMachineCost ?? 0;
  }

  onWashMinutesChange(raw: number | string): void {
    this.line.washMinutes = Math.max(0, Number(raw) || 0);
    this.changed.emit();
    this.cdr.markForCheck();
  }

  private machineProfile(role: MachineProfileRole) {
    if (!this.generalSettings) return undefined;
    return getMachineProfilesForProductType(
      this.generalSettings,
      ProductType.RESINA,
    ).find((profile) => profile.role === role);
  }

  private resinCostParts(): ResinCostParts | null {
    return orderLineResinParts(this.line, this.product, {
      calculator: this.costCalculator,
      settings: this.generalSettings,
      supplies: this.supplies,
    });
  }
}
