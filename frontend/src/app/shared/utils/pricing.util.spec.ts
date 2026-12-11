import { priceFromCostAndMargin } from './pricing.util';

describe('priceFromCostAndMargin', () => {
  it('margen 100 % sobre costo sin mano de obra, mano de obra $1.000 sin margen', () => {
    expect(priceFromCostAndMargin(3000, 100, 1000)).toBe(5000);
  });

  it('sin mano de obra aplica el margen al costo total', () => {
    expect(priceFromCostAndMargin(3000, 100)).toBe(6000);
  });

  it('§16.1.1 (2026-12-11): el margen de error del proceso va sin el margen del área', () => {
    // material + luz + máquina 33.338, error 30 % = 10.001, margen 200 %.
    expect(priceFromCostAndMargin(43339, 200, 0, 10001)).toBe(110015);
    // Con mano de obra: ni la mano de obra ni el error llevan margen.
    expect(priceFromCostAndMargin(44339, 200, 1000, 10001)).toBe(111015);
    // Margen 0: el precio es el costo.
    expect(priceFromCostAndMargin(43339, 0, 0, 10001)).toBe(43339);
  });

  it('ignora mano de obra mayor al costo', () => {
    expect(priceFromCostAndMargin(1000, 100, 5000)).toBe(1000);
  });
});
