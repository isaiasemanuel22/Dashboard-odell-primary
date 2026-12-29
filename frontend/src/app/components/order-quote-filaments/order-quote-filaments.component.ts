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
  FdmFilamentLine,
  FilamentType,
  GeneralSettings,
  OrderLineDraft,
  Product,
  ProductType,
  Supply,
} from '../../core/models';
import { ProductCostCalculationService } from '../../core/services/product-cost-calculation.service';
import { SuppliesService } from '../../core/services/settings.service';
import { productUsesPieceAssembly } from '../../shared/utils/product.helpers';
import { FilamentLineListComponent } from './filament-line-list.component';
import { FILAMENT_TYPE_LABELS } from '../../shared/constants/labels';
import { CostWithMarginComponent } from '../cost-with-margin/cost-with-margin.component';
import {
  createEmptyFdmFilamentLine,
  normalizeFdmFilaments,
  totalFdmFilamentGrams,
} from '../../shared/utils/fdm.helpers';
import { hasNoMaterial, isResinQuoteLine } from '../../shared/utils/order-fdm-quote.util';
import { SettingsFacade } from '../../store/settings/settings.facade';
import {
  formatOrderQuoteNumber,
  isOrderQuoteCatalogLocked,
} from '../order-quote-composition.util';
import { orderLine3dBreakdown } from '../order-line-cost.util';

@Component({
  selector: 'app-order-quote-filaments',
  standalone: true,
  imports: [FormsModule, FilamentLineListComponent, CostWithMarginComponent],
  templateUrl: './order-quote-filaments.component.html',
  styleUrl: './order-quote-filaments.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderQuoteFilamentsComponent implements OnInit {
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
    if (isResinQuoteLine(this.line, this.product ?? undefined)) return false;
    // Un combo (o un producto del catálogo que no es FDM) no lleva filamento propio.
    const product = this.product;
    if (product && (productUsesPieceAssembly(product) || product.type !== ProductType.FDM)) {
      return false;
    }
    return true;
  }

  get catalogLocked(): boolean {
    return isOrderQuoteCatalogLocked(this.line);
  }

  get quoteFilaments(): FdmFilamentLine[] {
    if (!this.line.filaments?.length) {
      const restored = normalizeFdmFilaments(undefined, {
        grams: this.line.grams,
        filamentType: this.line.filamentType,
      });
      this.line.filaments = restored.length
        ? restored
        : [createEmptyFdmFilamentLine(this.line.filamentType ?? FilamentType.PLA)];
    }
    return this.line.filaments;
  }

  get filamentSummary(): string {
    const rows = this.line.filaments ?? [];
    const active = rows.filter((row) => Number(row.grams) > 0);
    const counted = active.length ? active : rows;
    const count = counted.length || 1;
    const grams = rows.length
      ? totalFdmFilamentGrams(rows)
      : Number(this.line.grams) || 0;
    const types = [
      ...new Set(counted.map((row) => row.filamentType).filter(Boolean)),
    ];
    const typeLabel = hasNoMaterial(this.line, this.product ?? undefined)
      ? 'Sin material'
      : types.length
        ? types.map((type) => FILAMENT_TYPE_LABELS[type]).join(' · ')
        : this.line.filamentType
          ? FILAMENT_TYPE_LABELS[this.line.filamentType]
          : 'Sin material';
    const noun = count === 1 ? 'filamento' : 'filamentos';
    return `${count} ${noun} · ${formatOrderQuoteNumber(grams)} g · ${typeLabel}`;
  }

  get materialCost(): number {
    const breakdown = orderLine3dBreakdown(this.line, this.product, {
      calculator: this.costCalculator,
      settings: this.generalSettings,
      supplies: this.supplies,
    });
    return breakdown?.materialCost ?? 0;
  }

  onFilamentsChange(filaments: FdmFilamentLine[]): void {
    this.line.filaments = filaments;
    this.line.grams = totalFdmFilamentGrams(filaments);
    this.line.filamentType = filaments.find(
      (item) => item.filamentType,
    )?.filamentType;
    this.changed.emit();
    this.cdr.markForCheck();
  }
}
