import {
  buildPriceRows,
  hasAdjustedLine,
  withLinePercent,
} from './product-price-rows.util';

describe('product-price-rows.util (§16.6)', () => {
  const unitPrices: Record<string, number> = { tinta: 100, caja: 400 };
  const base = {
    unitPriceOf: (id: string) => unitPrices[id] ?? 0,
    supplyName: (id: string) => id,
    errorMarginPercent: 10,
  };

  it('suma costos y totales; la mano de obra suma al total y a la ganancia, no al costo', () => {
    const result = buildPriceRows({
      ...base,
      supplyLines: [{ id: 'a', supplyId: 'tinta', quantity: 10 }],
      packagingLines: [{ id: 'b', supplyId: 'caja', quantity: 1 }],
      process: { cost: 1000, areaMarginPercent: 50 },
      laborCost: 300,
    });
    expect(result.rows.map((r) => r.kind)).toEqual([
      'process',
      'supply',
      'packaging',
      'labor',
    ]);
    // §16.1.1 (2026-12-13): la mano de obra no es costo.
    expect(result.cost).toBe(1000 + 1100 + 400);
    expect(result.total).toBe(1500 + 2100 + 500 + 300);
    const labor = result.rows.at(-1)!;
    expect(labor.cost).toBe(0);
    expect(labor.total).toBe(300);
    expect(labor.percent).toBeNull();
    expect(labor.editable).toBeFalse();
    expect(result.profit).toBe(result.total - result.cost);
    expect(result.profit).toBe(500 + 1000 + 100 + 300);
  });

  it('proceso §16.1.1: el % es el del área y no se aplica al margen de error', () => {
    const result = buildPriceRows({
      ...base,
      process: { cost: 43339, errorCost: 10001, areaMarginPercent: 200 },
    });
    expect(result.rows[0].cost).toBe(43339);
    expect(result.rows[0].percent).toBe(200);
    expect(result.rows[0].total).toBe(110015);
    expect(result.rows[0].errorCost).toBe(10001);
  });

  it('el desglose del proceso queda debajo de su fila', () => {
    const result = buildPriceRows({
      ...base,
      process: {
        cost: 1000,
        areaMarginPercent: 40,
        children: [{ label: 'Material', cost: 600 }],
      },
    });
    expect(result.rows[0].children).toEqual([{ label: 'Material', cost: 600 }]);
  });

  it('una pieza con % usa su costo; sin %, su precio de lista', () => {
    const result = buildPriceRows({
      ...base,
      pieces: [
        { index: 0, name: 'Base', quantity: 2, unitCost: 1000, listUnitPrice: 1800 },
        {
          index: 1,
          name: 'Tapa',
          quantity: 1,
          unitCost: 500,
          listUnitPrice: 900,
          marginPercent: 20,
        },
      ],
    });
    expect(result.rows[0].total).toBe(3600);
    expect(result.rows[0].adjusted).toBeFalse();
    expect(result.rows[1].total).toBe(600);
    expect(result.rows[1].adjusted).toBeTrue();
  });

  it('el packaging de las piezas va en una fila aparte que cierra la suma', () => {
    const result = buildPriceRows({
      ...base,
      packagingLines: [{ id: 'b', supplyId: 'caja', quantity: 1 }],
      packagingExtraValue: 200,
    });
    const total = result.rows.reduce((sum, r) => sum + r.total, 0);
    expect(total).toBe(Math.round(600 * 1.25));
    expect(result.rows.some((r) => r.key === 'packaging-pieces')).toBeTrue();
  });

  it('withLinePercent cambia o borra solo la línea pedida', () => {
    const lines = [
      { id: 'a', supplyId: 'tinta', quantity: 1 },
      { id: 'b', supplyId: 'caja', quantity: 1 },
    ];
    const adjusted = withLinePercent(lines, 'a', 25);
    expect(adjusted[0].marginPercent).toBe(25);
    expect(adjusted[1].marginPercent).toBeUndefined();
    expect(hasAdjustedLine(adjusted)).toBeTrue();
    const cleared = withLinePercent(adjusted, 'a', null);
    expect('marginPercent' in cleared[0]).toBeFalse();
    expect(hasAdjustedLine(cleared)).toBeFalse();
  });
});
