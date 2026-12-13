import { priceFromCostAndMargin, totalCostFromBreakdown } from './pricing.util';
import {
  markupPercentOnCost,
  markupPercentOnCostRounded,
} from './product-margin.util';

describe('priceFromCostAndMargin', () => {
  it('margen 100 % sobre el costo (sin mano de obra), mano de obra $1.000 sin margen', () => {
    // §16.1.1 (2026-12-13): el costo ya no trae la mano de obra.
    expect(priceFromCostAndMargin(2000, 100, 1000)).toBe(5000);
  });

  it('sin mano de obra aplica el margen al costo total', () => {
    expect(priceFromCostAndMargin(3000, 100)).toBe(6000);
  });

  it('§16.1.1 (2026-12-11): el margen de error del proceso va sin el margen del área', () => {
    // material + luz + máquina 33.338, error 30 % = 10.001, margen 200 %.
    expect(priceFromCostAndMargin(43339, 200, 0, 10001)).toBe(110015);
    // Con mano de obra: ni la mano de obra ni el error llevan margen.
    expect(priceFromCostAndMargin(43339, 200, 1000, 10001)).toBe(111015);
    // Margen 0: el precio es el costo.
    expect(priceFromCostAndMargin(43339, 0, 0, 10001)).toBe(43339);
  });

  it('§16.1.1 (2026-12-13): ejemplo MO $3.000 → costo $43.339, precio $113.015, ganancia $69.676', () => {
    const price = priceFromCostAndMargin(43339, 200, 3000, 10001);
    expect(price).toBe(113015);
    expect(price - 43339).toBe(69676);
  });

  it('la mano de obra se suma entera aunque supere al costo', () => {
    expect(priceFromCostAndMargin(1000, 100, 5000)).toBe(7000);
    // Solo mano de obra: costo 0, precio = mano de obra.
    expect(priceFromCostAndMargin(0, 100, 800)).toBe(800);
    expect(priceFromCostAndMargin(0, 100)).toBe(0);
  });
});

describe('totalCostFromBreakdown (§16.1.1, 2026-12-13)', () => {
  it('no suma la mano de obra al costo', () => {
    expect(
      totalCostFromBreakdown({
        materialCost: 1000,
        purgeCost: 100,
        energyCost: 50,
        machineCost: 150,
        errorMarginCost: 130,
        laborCost: 3000,
      }),
    ).toBe(1430);
  });
});

describe('markupPercentOnCost (§16.1.1, 2026-12-13)', () => {
  it('(precio − costo) ÷ costo, con la mano de obra dentro de la ganancia', () => {
    // costo 43.339, precio 113.015 → ganancia 69.676 → 161 %.
    expect(markupPercentOnCostRounded(113015, 43339)).toBe(161);
    expect(markupPercentOnCost(1000, 0)).toBeNull();
  });
});
