import { EstampadoSupplyLine } from '../common/interfaces';
import {
  packagingPriceItems,
  pieceTotal,
  percentFromTotal,
  processPercentFromTotal,
  processPriceItem,
  processTotalFromPercent,
  supplyPriceItems,
  totalFromPercent,
} from './price-items.util';
import {
  packagingPriceFromValue,
  supplyPriceFromValue,
} from './supply-line-value.util';

const line = (
  id: string,
  quantity: number,
  marginPercent?: number | null,
): EstampadoSupplyLine => ({
  id,
  supplyId: id,
  quantity,
  ...(marginPercent !== undefined ? { marginPercent } : {}),
});

describe('price-items.util', () => {
  it('totalFromPercent y percentFromTotal', () => {
    expect(totalFromPercent(1000, 100)).toBe(2000);
    expect(totalFromPercent(1000, 0)).toBe(1000);
    expect(percentFromTotal(1000, 2000)).toBe(100);
    expect(percentFromTotal(0, 100)).toBeNull();
  });

  it('insumo §16.3: costo 4550 -> total 8050 (% ~ 76,92)', () => {
    // valor 3500 + error 30 % = 1050 -> costo 4550; 2 × 3500 + 1050 = 8050.
    const result = supplyPriceItems([line('a', 35)], () => 100, 30);
    expect(result.items[0].cost).toBe(4550);
    expect(result.total).toBe(8050);
    expect(result.items[0].total).toBe(8050);
    expect(result.items[0].percent).toBeCloseTo(76.92, 2);
  });

  it('insumo ajustado 100 % sobre 1000 -> 2000', () => {
    const result = supplyPriceItems([line('a', 10, 100)], () => 100, 0);
    expect(result.items[0]).toMatchObject({ cost: 1000, total: 2000 });
    expect(result.items[0].adjusted).toBe(true);
    expect(result.total).toBe(2000);
  });

  it('insumos: las líneas con ajuste suman su propio total y las demás la fórmula', () => {
    const result = supplyPriceItems(
      [line('a', 10), line('b', 10, 50)],
      () => 100,
      10,
    );
    const defaults = supplyPriceFromValue(1000, 10);
    expect(result.total).toBe(defaults + Math.round(1100 * 1.5));
    expect(result.items[0].total).toBe(defaults);
  });

  it('insumos sin ajustes: idéntico a la fórmula actual en casos aleatorios', () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 300; i += 1) {
      const count = 1 + Math.floor(rnd() * 5);
      const lines = Array.from({ length: count }, (_, k) =>
        line(`s${k}`, 1 + Math.floor(rnd() * 9) + rnd()),
      );
      const prices = lines.map(() => Math.round(rnd() * 5000) / 3);
      const unit = (id: string) => prices[Number(id.slice(1))];
      const err = Math.floor(rnd() * 40);
      const value = Math.round(
        lines.reduce((sum, l, k) => sum + prices[k] * l.quantity, 0),
      );
      const result = supplyPriceItems(lines, unit, err);
      expect(result.total).toBe(supplyPriceFromValue(value, err));
      expect(result.items.reduce((sum, item) => sum + item.total, 0)).toBe(
        result.total,
      );
    }
  });

  it('packaging 1000 -> 1250; ajustado y piezas', () => {
    expect(packagingPriceItems([line('a', 10)], () => 100).total).toBe(1250);
    expect(packagingPriceItems([line('a', 10, 0)], () => 100).total).toBe(1000);
    // Packaging de piezas (sin ajuste) suma a la parte por defecto.
    expect(packagingPriceItems([line('a', 10)], () => 100, 800).total).toBe(
      packagingPriceFromValue(1800),
    );
  });

  it('packaging sin ajustes: filas suman el total', () => {
    const result = packagingPriceItems(
      [line('a', 3), line('b', 3), line('c', 3)],
      () => 33,
    );
    expect(result.total).toBe(packagingPriceFromValue(297));
    expect(result.items.reduce((sum, item) => sum + item.total, 0)).toBe(
      result.total,
    );
  });

  it('proceso: margen del área o ajuste', () => {
    expect(processPriceItem(1000, 80).total).toBe(1800);
    expect(processPriceItem(1000, 80, 0)).toMatchObject({
      total: 1000,
      adjusted: true,
    });
    expect(processPriceItem(0, 80).percent).toBeNull();
  });

  it('proceso §16.1.1 (2026-12-11): el margen de error va sin el margen del área', () => {
    // material + luz + máquina 33.338, error 30 % = 10.001, margen 200 %.
    const item = processPriceItem(43339, 200, null, 10001);
    expect(item.cost).toBe(43339);
    expect(item.percent).toBe(200);
    expect(item.total).toBe(110015);
    expect(processTotalFromPercent(43339, 200, 10001)).toBe(110015);
    expect(processPercentFromTotal(43339, 110015, 10001)).toBeCloseTo(200, 6);
    // Con % guardado también queda afuera el error.
    expect(processPriceItem(43339, 200, 100, 10001).total).toBe(76677);
    // Sin error es la fórmula de siempre.
    expect(processTotalFromPercent(1000, 80)).toBe(1800);
    expect(processPercentFromTotal(1000, 1000, 1000)).toBeNull();
  });

  it('pieza: sin ajuste su precio de lista; con ajuste costo × (1 + %)', () => {
    expect(pieceTotal(1000, 1700)).toBe(1700);
    expect(pieceTotal(1000, 1700, null)).toBe(1700);
    expect(pieceTotal(1000, 1700, 50)).toBe(1500);
  });
});
