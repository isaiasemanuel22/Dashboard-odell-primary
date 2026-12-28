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
  CostBreakdown,
  GeneralSettings,
  OrderLineDraft,
  Product,
  Supply,
} from '../../../../../core/models';
import { productUsesPieceAssembly } from '../../../../../shared/utils/product.helpers';
import { ProductCostCalculationService } from '../../../../../core/services/product-cost-calculation.service';
import { SuppliesService } from '../../../../../core/services/settings.service';
import {
  isResinQuoteLine,
  lineSuppliesForDisplay,
} from '../../../../../shared/utils/order-fdm-quote.util';
import {
  defaultPricedResinTypeCode,
} from '../../../../../shared/utils/resin-type.util';
import { CurrencyArsPipe } from '../../../../../shared/pipes/labels.pipe';
import { SettingsFacade } from '../../../../../store/settings/settings.facade';
import { OrderQuoteErrorMarginComponent } from '../../../../../components/order-quote-error-margin/order-quote-error-margin.component';
import { OrderQuoteEstampadoSuppliesComponent } from '../../../../../components/order-quote-estampado-supplies/order-quote-estampado-supplies.component';
import { OrderQuoteFilamentsComponent } from '../../../../../components/order-quote-filaments/order-quote-filaments.component';
import { OrderQuoteLaborComponent } from '../../../../../components/order-quote-labor/order-quote-labor.component';
import { OrderQuotePrintComponent } from '../../../../../components/order-quote-print/order-quote-print.component';
import { OrderQuoteResinAlcoholComponent } from '../../../../../components/order-quote-resin-alcohol/order-quote-resin-alcohol.component';
import { OrderQuoteResinCureComponent } from '../../../../../components/order-quote-resin-cure/order-quote-resin-cure.component';
import { OrderQuoteResinMaterialComponent } from '../../../../../components/order-quote-resin-material/order-quote-resin-material.component';
import { OrderQuoteResinWashComponent } from '../../../../../components/order-quote-resin-wash/order-quote-resin-wash.component';
import {
  formatOrderQuoteNumber,
  isOrderQuoteCatalogLocked,
} from '../../../../../components/order-quote-composition.util';
import {
  clampErrorMarginPercent,
  supplyErrorFromValue,
  supplyLinesValue,
} from '../../../../../shared/utils/supply-line-value.util';
import {
  OrderLineCostContext,
  orderLine3dBreakdown,
  orderLineLaborCost,
  orderLineResinParts,
  resolveLinePurgeGrams,
} from '../../../../../components/order-line-cost.util';

@Component({
  selector: 'app-order-quote-3d-composition',
  standalone: true,
  imports: [
    CurrencyArsPipe,
    OrderQuoteResinMaterialComponent,
    OrderQuoteResinAlcoholComponent,
    OrderQuoteResinWashComponent,
    OrderQuoteResinCureComponent,
    OrderQuoteFilamentsComponent,
    OrderQuotePrintComponent,
    OrderQuoteLaborComponent,
    OrderQuoteEstampadoSuppliesComponent,
    OrderQuoteErrorMarginComponent,
  ],
  templateUrl: './order-quote-3d-composition.component.html',
  styleUrl: './order-quote-3d-composition.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderQuote3dCompositionComponent implements OnInit {
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly suppliesService = inject(SuppliesService);
  private readonly costCalculator = inject(ProductCostCalculationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) line!: OrderLineDraft;
  @Input() product: Product | null = null;
  @Input({ required: true }) lineIndex!: number;
  /** Preferida del form de producto (se propaga al bloque Impresión). */
  @Input() preferredPrinterId: string | null = null;
  /** When false, Filamento/Resina toggle is hidden (line orchestrates process). */
  @Input() showProcessToggle = true;
  /**
   * Mirror of line.printProcess so OnPush re-checks when the parent toggles
   * Filamento/Resina without replacing the line object.
   */
  @Input() printProcess: 'fdm' | 'resina' | null | undefined;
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

  get errorMarginPercent(): number {
    return clampErrorMarginPercent(
      this.generalSettings?.errorMarginPercent ?? 0,
    );
  }

  /** Combo del catálogo: no imprime por sí mismo, sus piezas ya están costeadas. */
  get isPieceCombo(): boolean {
    return !!this.product && productUsesPieceAssembly(this.product);
  }

  get suppliesCost(): number {
    return supplyLinesValue(lineSuppliesForDisplay(this.line, this.product), (supplyId) => {
      const supply = this.supplies.find((item) => item.id === supplyId);
      return supply ? Number(supply.unitPrice) || 0 : 0;
    });
  }

  /** Valor del packaging de la línea (cantidad × precio unitario). */
  get packagingCost(): number {
    return supplyLinesValue(this.line.packagingSupplies, (supplyId) => {
      const supply = this.supplies.find((item) => item.id === supplyId);
      return supply ? Number(supply.unitPrice) || 0 : 0;
    });
  }

  /** Purga del producto de catálogo. El formulario de producto trae su propia fila (`amsPurge`). */
  get productPurgeGrams(): number {
    return this.product && !this.isResin
      ? resolveLinePurgeGrams(this.line, this.product)
      : 0;
  }

  get purgeMeta(): string {
    return `${formatOrderQuoteNumber(this.productPurgeGrams)} g · se descartan al cambiar de color`;
  }

  get purgeCost(): number {
    return this.breakdown()?.purgeCost ?? 0;
  }

  get errorMarginCost(): number {
    const processError = this.breakdown()?.errorMarginCost ?? 0;
    return processError + supplyErrorFromValue(this.suppliesCost, this.errorMarginPercent);
  }

  /** Suma de las filas del desglose, por unidad. */
  get totalCost(): number {
    return (
      this.processCost +
      this.suppliesCost +
      this.packagingCost +
      orderLineLaborCost(this.line, this.generalSettings) +
      this.errorMarginCost
    );
  }

  /** Material e impresión, sin mano de obra ni margen de error. */
  private get processCost(): number {
    if (this.isResin) {
      const parts = orderLineResinParts(this.line, this.product, this.costContext);
      return parts
        ? parts.resinCost +
            parts.washSupplyCost +
            (this.isPieceCombo ? 0 : parts.printCost) +
            parts.washMachineCost +
            parts.cureMachineCost
        : 0;
    }
    // Con piezas no hay filas de filamento ni de impresión.
    const breakdown = this.isPieceCombo ? null : this.breakdown();
    return breakdown
      ? breakdown.materialCost +
          (breakdown.purgeCost ?? 0) +
          breakdown.energyCost +
          breakdown.machineCost
      : 0;
  }

  private get costContext(): OrderLineCostContext {
    return {
      calculator: this.costCalculator,
      settings: this.generalSettings,
      supplies: this.supplies,
    };
  }

  private breakdown(): CostBreakdown | null {
    return orderLine3dBreakdown(
      this.line,
      this.product,
      this.costContext,
      this.preferredPrinterId,
    );
  }

  get errorMarginMeta(): string {
    if (!this.generalSettings) return 'Cargando Ajustes…';
    const purge = this.isResin
      ? 0
      : resolveLinePurgeGrams(this.line, this.product);
    // Verificar presencia de insumos (no solo costo, que depende de que los precios estén cargados).
    const displayedSupplies = lineSuppliesForDisplay(this.line, this.product);
    const hasSupplies = displayedSupplies.some(
      (e) => !!e.supplyId && (Number(e.quantity) || 0) > 0,
    );
    if (purge > 0 && hasSupplies) {
      return `${this.errorMarginPercent}% sobre material, purga, luz, máquina e insumos`;
    }
    if (purge > 0) {
      return `${this.errorMarginPercent}% sobre material, purga, luz y máquina`;
    }
    if (hasSupplies) {
      return `${this.errorMarginPercent}% sobre material, luz, máquina e insumos`;
    }
    return `${this.errorMarginPercent}% sobre material, luz y máquina`;
  }

  setPrintProcess(process: 'fdm' | 'resina'): void {
    if (this.line.productId?.trim()) return;
    if (this.line.printProcess === process) return;
    this.line.printProcess = process;
    if (process === 'resina') {
      this.line.filaments = undefined;
      this.line.filamentType = undefined;
      if (!this.line.resinType) {
        this.line.resinType = defaultPricedResinTypeCode(
          this.generalSettings,
          this.supplies,
        );
      }
      this.line.washMinutes ??= 0;
      this.line.cureMinutes ??= 0;
    } else {
      this.line.resinType = undefined;
      this.line.washMinutes = undefined;
      this.line.cureMinutes = undefined;
    }
    this.changed.emit();
    this.cdr.markForCheck();
  }

  onChildChanged(): void {
    this.changed.emit();
    this.cdr.markForCheck();
  }
}
