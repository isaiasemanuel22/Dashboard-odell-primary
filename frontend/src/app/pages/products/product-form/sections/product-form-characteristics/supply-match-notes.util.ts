import {
  Characteristic,
  EstampadoSupplyLine,
  INDISTINTO_COLOR_ID,
  ProductCharacteristic,
  Supply,
} from '../../../../../core/models';
import {
  COLOR_CHARACTERISTIC_ID,
  saleCharacteristics,
} from '../../../../../shared/utils/product-variants.util';
import { supplyDisplayName } from '../../../../../shared/utils/supply-name.util';
import { generalCharacteristics } from '../../../../../shared/utils/supply-choice.util';
import { joinWithAnd } from './product-form-characteristics.util';

/** Con qué se elige el insumo a descontar, por cada insumo de la receta (§31). */
export function supplyMatchNotes(
  characteristics: ProductCharacteristic[],
  lines: readonly EstampadoSupplyLine[],
  supplies: readonly Supply[],
  catalog: readonly Characteristic[],
): string[] {
  const sale = saleCharacteristics({ characteristics }, catalog, []);
  const notes = lines.flatMap((line) => {
    const supply = supplies.find((item) => item.id === line.supplyId);
    if (!supply) return [];
    const names = sale
      .filter((item) =>
        item.id === COLOR_CHARACTERISTIC_ID
          ? !!supply.colorId && supply.colorId !== INDISTINTO_COLOR_ID
          : supply.characteristics?.some(
              (entry) => entry.characteristicId === item.id,
            ),
      )
      .map((item) => item.name.toLowerCase());
    // Se eligen al vender, pero el producto todavía no las tiene marcadas.
    const pending = generalCharacteristics(supply, catalog)
      .filter((item) => !sale.some((own) => own.id === item.id))
      .map((item) => item.name.toLowerCase());
    if (!names.length && !supply.characteristics?.length) return [];
    if (!line.fixed && !names.length && !pending.length && !sale.length) return [];
    const text = line.fixed
      ? 'Descuenta siempre este insumo.'
      : names.length
        ? `Descuenta el insumo con igual ${joinWithAnd(names)} que lo vendido.`
        : pending.length
          ? `Falta marcar ${joinWithAnd(pending)} en el producto: por ahora descuenta siempre ${supplyDisplayName(supply)}.`
          : 'Descuenta siempre este insumo.';
    return [{ name: supplyDisplayName(supply), text }];
  });
  // Con un solo insumo no hace falta nombrarlo.
  return lines.filter((line) => line.supplyId).length > 1
    ? notes.map((note) => `${note.name}: ${note.text}`)
    : notes.map((note) => note.text);
}
