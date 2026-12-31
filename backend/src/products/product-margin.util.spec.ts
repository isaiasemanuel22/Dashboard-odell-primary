import {
  priceForTargetMarkup,
  processMarginPercent,
  productMarkupPercent,
  roundPrice,
} from './product-margin.util';

describe('product-margin.util', () => {
  describe('productMarkupPercent', () => {
    it('calcula markup sobre el costo', () => {
      expect(productMarkupPercent(1400, 1000)).toBeCloseTo(40);
      expect(productMarkupPercent(500, 1000)).toBeCloseTo(-50);
    });

    it('devuelve null si el costo es <= 0', () => {
      expect(productMarkupPercent(1000, 0)).toBeNull();
      expect(productMarkupPercent(1000, -10)).toBeNull();
    });
  });

  describe('roundPrice', () => {
    it('no redondea con roundTo 0', () => {
      expect(roundPrice(1234.56, 0)).toBe(1234.56);
    });

    it('redondea hacia arriba a 100 o 500', () => {
      expect(roundPrice(1001, 100)).toBe(1100);
      expect(roundPrice(1000, 100)).toBe(1000);
      expect(roundPrice(1001, 500)).toBe(1500);
      expect(roundPrice(1500, 500)).toBe(1500);
    });
  });

  describe('priceForTargetMarkup', () => {
    it('aplica markup y redondea a 100 por defecto', () => {
      expect(priceForTargetMarkup(1000, 40)).toBe(1400);
      expect(priceForTargetMarkup(1000, 41)).toBe(1500);
    });

    it('suma la mano de obra sin margen; el costo no la trae (§16.1.1, 2026-12-13)', () => {
      expect(priceForTargetMarkup(1000, 100, 0, 500)).toBe(2500);
      expect(priceForTargetMarkup(0, 100, 0, 500)).toBe(500);
    });

    it('respeta roundTo custom', () => {
      expect(priceForTargetMarkup(1000, 40, 500)).toBe(1500);
      expect(priceForTargetMarkup(1000, 40, 0)).toBe(1400);
    });
  });
});

describe('processMarginPercent', () => {
  it('QA taza x2: proceso 100 %', () => {
    // 7.822 − (500 + 5.750 + 1.250) = 322 sobre costo 161
    expect(processMarginPercent(7822, 161, 7500)).toBeCloseTo(100);
  });

  it('precio fijo: el fijo también descuenta mano de obra, insumos y packaging', () => {
    expect(Math.round(processMarginPercent(9000, 161, 7500) as number)).toBe(
      832,
    );
  });

  it('el error del proceso va aparte: base 33.338, error 10.001, área 200 % → 200 %', () => {
    // Precio 110.015 = 33.338 × 3 + 10.001; el error no lleva margen.
    expect(processMarginPercent(110015, 33338, 10001)).toBeCloseTo(200, 2);
  });

  it('devuelve null con costo 0', () => {
    expect(processMarginPercent(1000, 0, 0)).toBeNull();
  });
});
