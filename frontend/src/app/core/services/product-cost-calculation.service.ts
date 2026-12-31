import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import {
  CalculateCostPayload,
  CostBreakdown,
  FilamentType,
  GeneralSettings,
  ImpresoWithCost,
  MachineProfileRole,
  PaperType,
  ProductType,
  ResinType,
  Supply,
} from '../models';
import {
  calculatePaperCostFromPricePerSqm,
  paperReferenceKey,
} from '../../shared/utils/paper-cost.util';
import { selectImpresos } from '../../store/impresos/impresos.selectors';
import { selectSupplies } from '../../store/supplies/supplies.selectors';
import { resolveFdmFilaments } from '../../shared/utils/fdm.helpers';
import {
  normalizeEstampadoPressCycles,
  normalizeEstampadoPrints,
  resolvePrintDimensions,
  totalEstampadoPressMinutes,
} from '../../shared/utils/estampado.helpers';
import { supplyLinesValue as sumSupplyLines } from '../../shared/utils/supply-line-value.util';
import {
  calcWashSupplyCost,
  calculateMachineOverhead,
  calculateMachineOverheadForRole,
  getMachineProfilesForProductType,
  resolveWashBathUses,
} from '../../shared/utils/machine-profile.util';
import {
  resolveFilamentPricePerKg,
  resolveResinPricePerLiter,
} from '../../shared/utils/material-type-price.util';
import { calcPurgeCost } from '../../shared/utils/cost-material.util';
import { supplyDisplayName } from '../../shared/utils/supply-name.util';

export interface ProductCostCalculationContext {
  settings: GeneralSettings;
  supplies?: Supply[];
  impresos?: ImpresoWithCost[];
}

/** Por qué el bloque Alcohol puede quedar en $0 (Q1). */
export type ResinWashSupplyStatus =
  | 'ok'
  | 'no-profile'
  | 'no-consumption'
  | 'missing-supply'
  | 'missing-price';

/** Desglose visual de costo de resina (order-form); no cambia el total. */
export interface ResinCostParts {
  resinCost: number;
  washSupplyCost: number;
  washMachineCost: number;
  cureMachineCost: number;
  printCost: number;
  printEnergyCost: number;
  printMachineCost: number;
  washMinutes: number;
  cureMinutes: number;
  printHours: number;
  washSupplyName: string | null;
  washConsumptionMl: number;
  washBathUses: number;
  washSupplyStatus: ResinWashSupplyStatus;
}

@Injectable({ providedIn: 'root' })
export class ProductCostCalculationService {
  private readonly store = inject(Store);

  private readonly suppliesSignal = this.store.selectSignal(selectSupplies);
  private readonly impresosSignal = this.store.selectSignal(selectImpresos);

  calculateCost(
    dto: CalculateCostPayload,
    context: ProductCostCalculationContext,
  ): CostBreakdown {
    const settings = context.settings;
    // [] vacío no debe tapar el store (order-form a veces aún no cargó supplies).
    const supplies = context.supplies?.length
      ? context.supplies
      : this.suppliesSignal();
    const impresos = context.impresos?.length
      ? context.impresos
      : this.impresosSignal();

    getMachineProfilesForProductType(settings, dto.type);

    const printTimeHours = Number(dto.printTimeHours) || 0;
    const workTimeHours = Number(dto.workTimeHours) || 0;
    const pressMinutes =
      dto.type === ProductType.ESTAMPADO
        ? totalEstampadoPressMinutes(
            dto.estampadoPressCycles,
            dto.pressMinutes,
          )
        : Number(dto.pressMinutes) || 0;

    const materialCost = this.calculateMaterialCost(
      dto,
      settings,
      supplies,
      impresos,
    );
    const purgeCost =
      dto.type === ProductType.FDM
        ? calcPurgeCost(dto.purgeGrams, dto, settings, supplies)
        : 0;
    const overhead = calculateMachineOverhead(
      settings,
      dto.type,
      {
        printTimeHours,
        washMinutes: dto.washMinutes,
        cureMinutes: dto.cureMinutes,
        pressMinutes,
      },
      dto.preferredPrinterId,
    );
    // Mano de obra: se cobra en el precio sin margen, pero no es costo; queda
    // entera en la ganancia (§16.1.1, 2026-12-13). Se informa en `laborCost`.
    const laborCost = workTimeHours * settings.laborCostPerHour;
    // El alcohol de lavado es un insumo: queda fuera del margen de error.
    const washSupplyCost =
      dto.type === ProductType.RESINA
        ? calcWashSupplyCost(settings, supplies, dto.type)
        : 0;
    const errorMarginCost = this.calculateErrorMarginCost(
      Math.max(0, materialCost - washSupplyCost),
      overhead.energyCost,
      overhead.machineCost,
      settings,
      purgeCost,
    );

    const totalCost = Math.round(
      materialCost +
        purgeCost +
        overhead.energyCost +
        overhead.machineCost +
        errorMarginCost,
    );

    return {
      materialCost: Math.round(materialCost),
      purgeCost: Math.round(purgeCost),
      energyCost: overhead.energyCost,
      machineCost: overhead.machineCost,
      errorMarginCost,
      laborCost: Math.round(laborCost),
      totalCost,
    };
  }

  calculateImpresoPaperCost(
    settings: GeneralSettings,
    paperType: PaperType,
    widthCm: number,
    heightCm: number,
  ): number {
    const pricePerSqm =
      settings.paperPricesPerSqm[paperReferenceKey(paperType)];
    return calculatePaperCostFromPricePerSqm(pricePerSqm, widthCm, heightCm);
  }

  /**
   * Partes del costo de una línea RESINA para la composición visual.
   * materialCost del breakdown = resinCost + washSupplyCost;
   * energy+machine = print + lavado + curado.
   */
  buildResinCostParts(
    dto: CalculateCostPayload,
    context: ProductCostCalculationContext,
  ): ResinCostParts {
    const settings = context.settings;
    const supplies = context.supplies?.length
      ? context.supplies
      : this.suppliesSignal();
    const grams = Number(dto.grams) || 0;
    const printHours = Number(dto.printTimeHours) || 0;
    const washMinutes = Number(dto.washMinutes) || 0;
    const cureMinutes = Number(dto.cureMinutes) || 0;
    const timeCtx = {
      printTimeHours: printHours,
      washMinutes,
      cureMinutes,
      pressMinutes: 0,
    };

    const resinCost = Math.round(
      this.calcResinCost(
        dto.brand,
        dto.resinType,
        grams,
        settings,
        supplies,
      ),
    );
    const washSupplyCost = Math.round(
      calcWashSupplyCost(settings, supplies, ProductType.RESINA),
    );

    const print = calculateMachineOverheadForRole(
      settings,
      ProductType.RESINA,
      timeCtx,
      MachineProfileRole.PRINT,
    );
    const wash = calculateMachineOverheadForRole(
      settings,
      ProductType.RESINA,
      timeCtx,
      MachineProfileRole.WASH,
    );
    const cure = calculateMachineOverheadForRole(
      settings,
      ProductType.RESINA,
      timeCtx,
      MachineProfileRole.CURE,
    );

    const washProfile = getMachineProfilesForProductType(
      settings,
      ProductType.RESINA,
    ).find((profile) => profile.role === MachineProfileRole.WASH);
    const washSupply = washProfile?.washSupplyId
      ? supplies.find((item) => item.id === washProfile.washSupplyId)
      : undefined;

    let washSupplyStatus: ResinWashSupplyStatus = 'ok';
    if (!washProfile?.washSupplyId) {
      washSupplyStatus = 'no-profile';
    } else if (!(Math.max(Number(washProfile.consumptionMl) || 0, 0) > 0)) {
      washSupplyStatus = 'no-consumption';
    } else if (!washSupply) {
      washSupplyStatus = 'missing-supply';
    } else if (!(Number(washSupply.unitPrice) > 0)) {
      washSupplyStatus = 'missing-price';
    }

    return {
      resinCost,
      washSupplyCost,
      washMachineCost: wash.total,
      cureMachineCost: cure.total,
      printCost: print.total,
      printEnergyCost: print.energyCost,
      printMachineCost: print.machineCost,
      washMinutes,
      cureMinutes,
      printHours,
      washSupplyName: washSupply ? supplyDisplayName(washSupply) : null,
      washConsumptionMl: Math.max(Number(washProfile?.consumptionMl) || 0, 0),
      washBathUses: resolveWashBathUses(washProfile?.washBathUses),
      washSupplyStatus,
    };
  }

  private calculateMaterialCost(
    dto: CalculateCostPayload,
    settings: GeneralSettings,
    supplies: Supply[],
    impresos: ImpresoWithCost[],
  ): number {
    const grams = Number(dto.grams) || 0;

    if (dto.type === ProductType.FDM) {
      const filaments = resolveFdmFilaments(dto);
      if (filaments.length) {
        return filaments.reduce(
          (sum, line) =>
            sum +
            this.calcFilamentCost(
              line.filamentType,
              line.grams,
              settings,
              supplies,
            ),
          0,
        );
      }
      return this.calcFilamentCost(dto.filamentType, grams, settings, supplies);
    }

    if (dto.type === ProductType.RESINA) {
      return (
        this.calcResinCost(
          dto.brand,
          dto.resinType,
          grams,
          settings,
          supplies,
        ) +
        calcWashSupplyCost(settings, supplies, dto.type)
      );
    }

    if (dto.type === ProductType.ESTAMPADO) {
      return this.calcEstampadoMaterialCost(dto, settings, supplies, impresos);
    }

    return 0;
  }

  private calcEstampadoMaterialCost(
    dto: CalculateCostPayload,
    settings: GeneralSettings,
    supplies: Supply[],
    impresos: ImpresoWithCost[],
  ): number {
    const getImpresoById = (id: string) =>
      impresos.find((item) => item.id === id);

    const prints = normalizeEstampadoPrints(dto.estampadoPrints);

    let paperCost = 0;
    if (prints.length) {
      paperCost = prints.reduce((sum, print) => {
        const dims = resolvePrintDimensions(print, getImpresoById);
        if (!dims) {
          return sum;
        }
        const quantity = Math.max(1, Math.round(Number(print.quantity) || 1));
        return (
          sum +
          this.calculateImpresoPaperCost(
            settings,
            dims.paperType,
            dims.widthCm,
            dims.heightCm,
          ) *
            quantity
        );
      }, 0);
    }

    return paperCost;
  }

  /** Precio unitario de un insumo del store (0 si no existe). */
  supplyUnitPrice(supplyId: string, supplies?: Supply[]): number {
    const catalog = supplies?.length ? supplies : this.suppliesSignal();
    const supply = catalog.find((item) => item.id === supplyId);
    return supply ? Number(supply.unitPrice) || 0 : 0;
  }

  /** Valor de insumos del producto o de la línea a medida. No incluye alcohol de lavado. */
  supplyLinesValue(
    lines: CalculateCostPayload['estampadoSupplies'],
    supplies?: Supply[],
  ): number {
    const catalog = supplies?.length ? supplies : this.suppliesSignal();
    return sumSupplyLines(lines, (supplyId) => {
      const supply = catalog.find((item) => item.id === supplyId);
      return supply ? Number(supply.unitPrice) || 0 : 0;
    });
  }

  private calcFilamentCost(
    materialType: FilamentType | undefined,
    grams: number,
    settings: GeneralSettings,
    supplies: Supply[],
  ): number {
    const pricePerKg = resolveFilamentPricePerKg(
      settings,
      materialType,
      supplies,
    );
    if (pricePerKg === null) return 0;
    return (grams / 1000) * pricePerKg;
  }

  private calcResinCost(
    brand: string | undefined,
    resinType: ResinType | string | undefined,
    grams: number,
    settings: GeneralSettings,
    supplies: Supply[],
  ): number {
    const pricePerLiter = resolveResinPricePerLiter(
      settings,
      resinType,
      supplies,
      brand,
    );
    if (pricePerLiter === null) return 0;
    // Campo `grams` del DTO = ml de resina.
    const liters = grams / 1000;
    return liters * pricePerLiter;
  }

  private calculateErrorMarginCost(
    materialCost: number,
    energyCost: number,
    machineCost: number,
    settings: GeneralSettings,
    purgeCost = 0,
  ): number {
    const percent = Math.min(
      Math.max(Number(settings.errorMarginPercent) || 0, 0),
      100,
    );
    if (percent === 0) {
      return 0;
    }
    const base =
      materialCost +
      Math.max(0, Number(purgeCost) || 0) +
      energyCost +
      machineCost;
    return Math.round(base * (percent / 100));
  }
}
