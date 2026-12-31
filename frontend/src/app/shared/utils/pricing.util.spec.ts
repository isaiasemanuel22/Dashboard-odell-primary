import { priceFromCostAndMargin } from './pricing.util';

describe('priceFromCostAndMargin', () => {
  it('margen 100 % sobre el costo (sin mano de obra), mano de obra $1.000 sin margen', () => {
    // La mano de obra no es costo (§16.1.1, 2026-12-13): el costo es $2.000.
    expect(priceFromCostAndMargin(2000, 100, 1000)).toBe(5000);
  });

  it('sin mano de obra aplica el margen al costo total', () => {
    expect(priceFromCostAndMargin(3000, 100)).toBe(6000);
  });

  it('§16.1.1 (2026-12-11): el margen de error del proceso va sin el margen del área', () => {
    // material + luz + máquina 33.338, error 30 % = 10.001, margen 200 %.
    expect(priceFromCostAndMargin(43339, 200, 0, 10001)).toBe(110015);
    // Margen 0: el precio es el costo.
    expect(priceFromCostAndMargin(43339, 0, 0, 10001)).toBe(43339);
  });

  it('§16.1.1 (2026-12-13): la mano de obra es ganancia; el precio no cambia', () => {
    // Base $33.338, error $10.001, mano de obra $3.000, margen 200 %:
    // costo $43.339 (antes $46.339), precio $113.015, ganancia $69.676.
    const cost = 43339;
    const price = priceFromCostAndMargin(cost, 200, 3000, 10001);
    expect(price).toBe(113015);
    expect(price - cost).toBe(69676);
    // Margen 0: costo + mano de obra.
    expect(priceFromCostAndMargin(cost, 0, 3000, 10001)).toBe(46339);
  });

  it('solo mano de obra: costo 0 y el precio es la mano de obra', () => {
    expect(priceFromCostAndMargin(0, 100, 5000)).toBe(5000);
    expect(priceFromCostAndMargin(0, 100)).toBe(0);
  });

  it('una mano de obra mayor que el costo se suma entera', () => {
    expect(priceFromCostAndMargin(1000, 100, 5000)).toBe(7000);
  });
});
