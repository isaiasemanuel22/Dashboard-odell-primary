import { ColorConfig, FdmFilamentLine } from '../../../../../core/models';
import {
  Bambu3mfFilament,
  Bambu3mfPlate,
} from '../../../../../shared/utils/bambu-3mf.parser';
import { bambuFilamentsToFdmLines } from '../../../../products/product-form/product-form-3mf-apply';

export interface OrderLine3mfData {
  /** Gramos con la purga ya repartida. */
  filaments: FdmFilamentLine[];
  printTimeHours: number | null;
  /** Purga incluida en los gramos (informativo). */
  purgeGrams: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Datos de una o varias placas para una línea de pedido o presupuesto (§30.1).
 * La línea no guarda purga aparte: se suma a cada filamento en proporción a sus
 * gramos, igual que se descuenta del stock. Mismo material y color = una fila.
 */
export function platesToOrderLineData(
  plates: readonly Bambu3mfPlate[],
  catalog: ColorConfig[],
): OrderLine3mfData {
  const merged = new Map<string, Bambu3mfFilament & { grams: number }>();
  let hours: number | null = null;
  let purgeTotal = 0;

  for (const plate of plates) {
    if (plate.printHours != null) hours = (hours ?? 0) + plate.printHours;
    const rows = plate.filaments.filter((row) => Number(row.grams) > 0);
    const total = rows.reduce((sum, row) => sum + Number(row.grams), 0);
    const purge = total > 0 ? Math.max(0, Number(plate.purgeGrams) || 0) : 0;
    purgeTotal += purge;
    for (const row of rows) {
      const grams = Number(row.grams) * (1 + purge / total);
      const key = `${row.type}|${row.color}`.toUpperCase();
      const existing = merged.get(key);
      if (existing) existing.grams += grams;
      else merged.set(key, { ...row, grams });
    }
  }

  const rows = [...merged.values()].map((row) => ({
    ...row,
    grams: round2(row.grams),
  }));
  return {
    filaments: rows.length ? bambuFilamentsToFdmLines(rows, catalog) : [],
    printTimeHours: hours === null ? null : round2(hours),
    purgeGrams: round2(purgeTotal),
  };
}
