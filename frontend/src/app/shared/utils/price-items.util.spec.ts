import {
  packagingPriceItems,
  percentFromTotal,
  pieceTotal,
  processPercentFromTotal,
  processPriceItem,
  processTotalFromPercent,
  supplyPriceItems,
  totalFromPercent,
} from './price-items.util';
import {
  packagingPriceFromValue,
  supplyCostFromValue,
  supplyPriceFromValue,
} from './supply-line-value.util';

const line = (
  id: string,
  quantity: number,
  marginPercent?: number | null,
) => ({
  id,
  supplyId: id,
  quantity,
  marginPercent,
});

describe('price-items.util', () => {
  it('sin ajustes es idéntico a la fórmula actual', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 200; n++) {
      const lines = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, i) =>
        line(`s${i}`, 1 + Math.floor(rnd() * 20)),
      );
      const unit = lines.map(() => 1 + Math.floor(rnd() * 5000) / 3);
      const error = Math.floor(rnd() * 30);
      const unitOf = (id: string) => unit[Number(id.slice(1))];
      const value = Math.round(
        lines.reduce((s, l) => s + unitOf(l.supplyId) * l.quantity, 0),
      );
      const sup = supplyPriceItems(lines, unitOf, error);
      expect(sup.total).toBe(supplyPriceFromValue(value, error));
      expect(sup.items.reduce((s, i) => s + i.total, 0)).toBe(sup.total);
      expect(sup.items.every((i) => i.cost >= 0)).toBeTrue();
      expect(supplyCostFromValue(value, error)).toBeGreaterThanOrEqual(0);
      const pack = packagingPriceItems(lines, unitOf);
      expect(pack.total).toBe(packagingPriceFromValue(value));
      expect(pack.items.reduce((s, i) => s + i.total, 0)).toBe(pack.total);
    }
  });

  it('taza §16.3: costo 4550 → total 8050', () => {
    expect(totalFromPercent(4550, 76.92)).toBe(8050);
    expect(percentFromTotal(4550, 8050)!).toBeCloseTo(76.92, 2);
  });

  it('ajuste 100% sobre 1000 → 2000; packaging 1000 → 1250', () => {
    expect(totalFromPercent(1000, 100)).toBe(2000);
    expect(packagingPriceItems([line('s0', 1)], () => 1000).total).toBe(1250);
    expect(percentFromTotal(0, 100)).toBeNull();
  });

  it('línea con ajuste suma su propio total', () => {
    const r = supplyPriceItems([line('s0', 1, 100), line('s1', 1)], () => 1000, 0);
    expect(r.items[0].total).toBe(2000);
    expect(r.items[1].total).toBe(2000);
    expect(r.total).toBe(4000);
  });

  it('proceso §16.1.1: el error va sin el %', () => {
    expect(processPriceItem(43339, 200, null, 10001)).toEqual(
      jasmine.objectContaining({ cost: 43339, percent: 200, total: 110015 }),
    );
    expect(processTotalFromPercent(43339, 200, 10001)).toBe(110015);
    expect(processPercentFromTotal(43339, 110015, 10001)!).toBeCloseTo(200, 6);
  });

  it('proceso y pieza', () => {
    expect(processPriceItem(1000, 50, null).total).toBe(1500);
    expect(processPriceItem(1000, 50, 100).total).toBe(2000);
    expect(pieceTotal(1000, 1800, null)).toBe(1800);
    expect(pieceTotal(1000, 1800, 100)).toBe(2000);
  });
});
