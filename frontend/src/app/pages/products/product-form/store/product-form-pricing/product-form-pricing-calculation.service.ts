import { Injectable } from '@angular/core';
import { priceFromCostAndMargin } from '../../../../../shared/utils/pricing.util';
import {
  packagingPriceFromValue,
  supplyCostFromValue,
  supplyPriceFromValue,
} from '../../../../../shared/utils/supply-line-value.util';

export interface ProductFormPricingCalculationInput {
  totalCost: number;
  profitMarginPercent: number;
  suggestedPrice?: number | null;
  componentsPrice?: number;
  catalogPrice?: number | null;
  /** Parte de totalCost que es valor de insumos (cantidad × unitario), sin error. */
  supplyValue?: number;
  /** Parte de totalCost que es packaging (valor, sin margen de error): precio = valor × 1,25 (§27.2). */
  packagingValue?: number;
  /** Margen de error de Ajustes (0–100); el error del insumo no lleva el recargo. */
  errorMarginPercent?: number;
  /**
   * Mano de obra: no es parte de totalCost (no es costo, §16.1.1, 2026-12-13);
   * se suma al precio sin margen y queda en la ganancia.
   */
  laborCost?: number;
  /**
   * Parte de totalCost que es margen de error del proceso (material, purga,
   * luz y máquina; sin el de los insumos): se suma sin margen (§16.1.1).
   */
  processErrorCost?: number;
  /** Precio de los insumos con el % guardado por línea (§16.6); sin valor, valor × 2 + error. */
  supplyPrice?: number | null;
  /** Precio del packaging con el % guardado por línea (§16.6); sin valor, valor × 1,25. */
  packagingPrice?: number | null;
  /** % de ganancia guardado del proceso (§16.6); sin valor, `profitMarginPercent`. */
  processMarginPercent?: number | null;
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export interface ProductFormPricingCalculationResult {
  price: number;
  profit: number;
}

@Injectable({ providedIn: 'root' })
export class ProductFormPricingCalculationService {
  sumContributions(contributions: Record<string, number>): number {
    return Object.values(contributions).reduce(
      (total, value) => total + (Number(value) || 0),
      0,
    );
  }

  calculate(
    input: ProductFormPricingCalculationInput,
  ): ProductFormPricingCalculationResult {
    const totalCost = Math.max(0, Number(input.totalCost) || 0);
    const suggestedPrice = Number(input.suggestedPrice);
    const catalogPrice = Number(input.catalogPrice);
    const componentsPrice = Math.max(0, Number(input.componentsPrice) || 0);
    const errorMarginPercent = Number(input.errorMarginPercent) || 0;
    const supplyValue = Math.max(0, Number(input.supplyValue) || 0);
    const packagingValue = Math.max(0, Number(input.packagingValue) || 0);
    const supplyOverride = finiteOrNull(input.supplyPrice);
    const packagingOverride = finiteOrNull(input.packagingPrice);
    const packagingPrice =
      packagingOverride ?? packagingPriceFromValue(packagingValue);
    const margin =
      finiteOrNull(input.processMarginPercent) ?? input.profitMarginPercent;

    let price = 0;

    if (Number.isFinite(suggestedPrice) && suggestedPrice > 0) {
      price = suggestedPrice;
    } else if (componentsPrice > 0) {
      // Combo (§16.1.3): lista de las piezas + armado sin margen + insumos × 2 + error.
      price =
        componentsPrice +
        Math.max(0, Number(input.laborCost) || 0) +
        (supplyOverride ??
          supplyPriceFromValue(supplyValue, errorMarginPercent)) +
        packagingPrice;
    } else if (Number.isFinite(catalogPrice) && catalogPrice > 0) {
      price = catalogPrice;
    } else if (totalCost > 0 || (Number(input.laborCost) || 0) > 0) {
      const cappedSupply = Math.min(totalCost, supplyValue);
      const supplyCost = supplyCostFromValue(
        cappedSupply,
        errorMarginPercent,
      );
      const cappedPackaging = Math.min(
        Math.max(0, totalCost - supplyCost),
        packagingValue,
      );
      price =
        priceFromCostAndMargin(
          Math.max(0, totalCost - supplyCost - cappedPackaging),
          margin,
          input.laborCost,
          input.processErrorCost,
        ) +
        (supplyOverride ??
          supplyPriceFromValue(cappedSupply, errorMarginPercent)) +
        (packagingOverride ?? packagingPriceFromValue(cappedPackaging));
    }

    return {
      price,
      profit: price - totalCost,
    };
  }
}
