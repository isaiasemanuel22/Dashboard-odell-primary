import { ProductFormPricingCalculationService } from './product-form-pricing-calculation.service';

describe('ProductFormPricingCalculationService', () => {
  const service = new ProductFormPricingCalculationService();

  it('aplica el margen solo al proceso y suma los insumos sin margen', () => {
    // costo total 5.467 = proceso 1.967 + insumos 3.500, margen 100%
    const result = service.calculate({
      totalCost: 5467,
      profitMarginPercent: 100,
      supplyValue: 3500,
    });

    // Insumos a costo × 2.
    expect(result.price).toBe(1967 * 2 + 7000);
    expect(result.profit).toBe(result.price - 5467);
  });

  it('remera $3000 / 10 %: precio de insumos 6300 y el error no lleva el 50 %', () => {
    // total = proceso 1000 + valor 3000 + error 300
    const result = service.calculate({
      totalCost: 4300,
      profitMarginPercent: 50,
      supplyValue: 3000,
      errorMarginPercent: 10,
    });
    expect(result.price).toBe(1500 + 6300);
    expect(result.profit).toBe(result.price - 4300);
  });

  it('§16.1.1: el error del proceso se suma sin margen; el insumo sigue igual', () => {
    // proceso 43.339 (error 10.001) + taza 3.500 con error 30 % = 1.050.
    const result = service.calculate({
      totalCost: 43339 + 4550,
      profitMarginPercent: 200,
      supplyValue: 3500,
      errorMarginPercent: 30,
      processErrorCost: 10001,
    });
    expect(result.price).toBe(110015 + 8050);
  });

  it('sin insumos aplica el margen al costo total', () => {
    expect(
      service.calculate({ totalCost: 1000, profitMarginPercent: 100 }).price,
    ).toBe(2000);
  });

  it('sin precios de piezas usa costo x margen', () => {
    const result = service.calculate({
      totalCost: 14488,
      profitMarginPercent: 200,
    });
    expect(result.price).toBe(43464);
  });

  it('combo: lista = suma de listas de piezas + armado sin margen + insumos x2 (§16.1.3)', () => {
    const result = service.calculate({
      totalCost: 3000,
      profitMarginPercent: 200,
      componentsPrice: 10700,
    });
    expect(result.price).toBe(10700);
    const withExtras = service.calculate({
      totalCost: 4000,
      profitMarginPercent: 200,
      componentsPrice: 10700,
      laborCost: 500,
      supplyValue: 200,
    });
    expect(withExtras.price).toBe(11600);
  });

  it('el precio sugerido tiene prioridad sobre costo x margen', () => {
    const result = service.calculate({
      totalCost: 14488,
      profitMarginPercent: 200,
      suggestedPrice: 50000,
      componentsPrice: 41601,
    });
    expect(result.price).toBe(50000);
  });

  it('la mano de obra no lleva margen ni es costo: suma $1.000 al precio y a la ganancia', () => {
    // §16.1.1 (2026-12-13): totalCost ya no incluye la mano de obra.
    const con = service.calculate({
      totalCost: 2000,
      profitMarginPercent: 100,
      laborCost: 1000,
    });
    expect(con.price).toBe(5000);
    expect(con.profit).toBe(3000);
    const sin = service.calculate({ totalCost: 2000, profitMarginPercent: 100 });
    expect(sin.price).toBe(4000);
    expect(con.profit - sin.profit).toBe(1000);
  });

  it('ejemplo 2026-12-13: costo $43.339, MO $3.000, 200 % → precio $113.015, ganancia $69.676', () => {
    const result = service.calculate({
      totalCost: 43339,
      profitMarginPercent: 200,
      laborCost: 3000,
      processErrorCost: 10001,
    });
    expect(result.price).toBe(113015);
    expect(result.profit).toBe(69676);
  });

  it('solo mano de obra: costo 0, precio = mano de obra', () => {
    const result = service.calculate({
      totalCost: 0,
      profitMarginPercent: 100,
      laborCost: 800,
    });
    expect(result.price).toBe(800);
    expect(result.profit).toBe(800);
  });
});

describe('ProductFormPricingCalculationService con ajustes por ítem (§16.6)', () => {
  const service = new ProductFormPricingCalculationService();

  it('sin ajustes da lo de siempre', () => {
    const base = service.calculate({
      totalCost: 5467,
      profitMarginPercent: 100,
      supplyValue: 3500,
    });
    const same = service.calculate({
      totalCost: 5467,
      profitMarginPercent: 100,
      supplyValue: 3500,
      supplyPrice: null,
      packagingPrice: null,
      processMarginPercent: null,
    });
    expect(same.price).toBe(base.price);
  });

  it('usa el precio de insumos con ajustes y el % del proceso', () => {
    const result = service.calculate({
      totalCost: 5467,
      profitMarginPercent: 100,
      supplyValue: 3500,
      supplyPrice: 4000,
      processMarginPercent: 50,
    });
    // proceso 1.967 × 1,5 + insumos 4.000
    expect(result.price).toBe(Math.round(1967 * 1.5) + 4000);
  });

  it('combo: suma el packaging ajustado', () => {
    const result = service.calculate({
      totalCost: 3000,
      profitMarginPercent: 200,
      componentsPrice: 10000,
      packagingValue: 400,
      packagingPrice: 400,
    });
    expect(result.price).toBe(10000 + 400);
  });
});
