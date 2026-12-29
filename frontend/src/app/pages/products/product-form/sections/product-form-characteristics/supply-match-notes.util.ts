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
import { joinWithAnd } from './product-form-characteristics.util';

/** Con qué se elige el insumo a descontar, por cada insumo de la receta (§31). */
export function supplyMatchNotes(
  characteristics: ProductCharacteristic[],
  lines: readonly EstampadoSupplyLine[],
  supplies: readonly Supply[],
  catalog: readonly Characteristic[],
): string[] {
  const sale = saleCharacteristics({ characteristics }, catalog, []);
  if (!sale.length) return [];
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
    if (!names.length && !supply.characteristics?.length) return [];
    const text = names.length
      ? `Descuenta el insumo con igual ${joinWithAnd(names)} que lo vendido.`
      : 'Descuenta siempre este insumo.';
    return [{ name: supplyDisplayName(supply), text }];
  });
  // Con un solo insumo no hace falta nombrarlo.
  return lines.filter((line) => line.supplyId).length > 1
    ? notes.map((note) => `${note.name}: ${note.text}`)
    : notes.map((note) => note.text);
}
