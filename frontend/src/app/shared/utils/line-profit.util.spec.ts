import { ServiceType } from '../../core/models';
import {
  LineProfitInput,
  applyLinePercent,
  applyLineTotal,
  documentProfitSummary,
  isLinePercentEditable,
  linePercent,
  lineCost,
  lineTotal,
} from './line-profit.util';
import { detectLossSale } from './loss-sale.util';

const line = (over: Partial<LineProfitInput>): LineProfitInput => ({
  serviceType: ServiceType.IMPRESION_3D,
  quantity: 1,
  unitPrice: 0,
  ...over,
});

describe('line-profit.util', () => {
  const classes: Array<[string, LineProfitInput, number, number]> = [
    ['3D', line({ quantity: 2, unitCost: 1000, unitPrice: 2500 }), 2000, 5000],
    [
      'estampado',
      line({
        serviceType: ServiceType.ESTAMPADO,
        quantity: 3,
        unitCost: 500,
        unitPrice: 900,
      }),
      1500,
      2700,
    ],
    [
      'diseño',
      line({
        serviceType: ServiceType.DISENO_GRAFICO,
        quantity: 3,
        unitCost: 2000,
        unitPrice: 5000,
        designUnitPrice: 5000,
      }),
      2000,
      5000,
    ],
    [
      'modelado',
      line({
        serviceType: ServiceType.MODELADO,
        quantity: 2,
        unitCost: 3000,
        unitPrice: 8000,
        designUnitPrice: 8000,
      }),
      3000,
      8000,
    ],
    [
      'insumo suelto',
      line({
        serviceType: ServiceType.INSUMO,
        quantity: 4,
        unitCost: 100,
        unitPrice: 200,
      }),
      400,
      800,
    ],
    [
      'tercero',
      line({
        serviceType: ServiceType.SERVICIO_TERCERO,
        quantity: 2,
        unitCost: 700,
        unitPrice: 1000,
      }),
      1400,
      2000,
    ],
  ];

  classes.forEach(([name, item, cost, total]) => {
    it(`calcula costo y total de ${name}`, () => {
      expect(lineCost(item)).toBe(cost);
      expect(lineTotal(item)).toBe(total);
      expect(linePercent(item)).toBeCloseTo((total / cost - 1) * 100, 6);
      expect(isLinePercentEditable(item)).toBeTrue();
    });
  });

  it('diseño con impresión: diseño una vez, impresión por unidad', () => {
    const item = line({
      serviceType: ServiceType.DISENO_GRAFICO,
      quantity: 3,
      unitCost: 1000,
      printUnitCost: 200,
      includesPrint: true,
      designUnitPrice: 3000,
      unitPrice: 3400,
    });
    expect(lineCost(item)).toBe(1600);
    expect(lineTotal(item)).toBe(3000 + 3 * 400);
  });

  it('caso quo-32: modelado x2, $9.000 una vez, costo $3.456', () => {
    const item = line({
      serviceType: ServiceType.MODELADO,
      quantity: 2,
      unitCost: 3456,
      unitPrice: 9000,
      designUnitPrice: 9000,
    });
    expect(lineCost(item)).toBe(3456);
    expect(lineTotal(item) - lineCost(item)).toBe(5544);
    expect(detectLossSale([{ ...item, productName: 'x' }], 9000).profit).toBe(
      5544,
    );
  });

  it('costo 0: sin % y solo se edita el total', () => {
    const item = line({ quantity: 2, unitCost: 0, unitPrice: 100 });
    expect(linePercent(item)).toBeNull();
    expect(isLinePercentEditable(item)).toBeFalse();
    expect(applyLinePercent(item, 50)).toBe(item);
  });

  it('applyLineTotal 1000 con cantidad 3 da unitPrice 333 y precio manual', () => {
    const item = line({
      quantity: 3,
      unitCost: 100,
      unitPrice: 500,
      listUnitPrice: 600,
    });
    const next = applyLineTotal(item, 1000);
    expect(next.unitPrice).toBe(333);
    expect(next.unitPriceManual).toBeTrue();
    expect(next.listUnitPrice).toBeUndefined();
    expect(item.unitPrice).toBe(500);
  });

  it('applyLinePercent fija el total desde el costo', () => {
    const next = applyLinePercent(
      line({ quantity: 2, unitCost: 1000, unitPrice: 1 }),
      50,
    );
    expect(lineTotal(next)).toBe(3000);
    expect(next.unitPrice).toBe(1500);
    expect(next.unitPriceManual).toBeTrue();
  });

  it('applyLineTotal en diseño solo cambia la parte de diseño', () => {
    const item = line({
      serviceType: ServiceType.DISENO_GRAFICO,
      quantity: 2,
      unitCost: 1000,
      printUnitCost: 100,
      includesPrint: true,
      designUnitPrice: 3000,
      unitPrice: 3500,
    });
    const next = applyLineTotal(item, 6000);
    expect(next.designUnitPrice).toBe(5000);
    expect(lineTotal(next)).toBe(6000);
    const plain = applyLineTotal(
      line({
        serviceType: ServiceType.MODELADO,
        quantity: 2,
        unitCost: 100,
        unitPrice: 300,
      }),
      900,
    );
    expect(plain.designUnitPrice).toBe(900);
    expect(lineTotal(plain)).toBe(900);
  });

  it('resumen con descuento 10 %', () => {
    const items = [
      line({ quantity: 2, unitCost: 1000, unitPrice: 2000 }),
      line({
        serviceType: ServiceType.MODELADO,
        quantity: 2,
        unitCost: 3000,
        unitPrice: 6000,
        designUnitPrice: 6000,
      }),
    ];
    const summary = documentProfitSummary(items, { discount: 1000 });
    expect(summary.subtotal).toBe(10000);
    expect(summary.cost).toBe(5000);
    expect(summary.discount).toBe(1000);
    expect(summary.total).toBe(9000);
    expect(summary.finalProfit).toBe(4000);
    expect(summary.finalPercent).toBeCloseTo(80, 6);
    expect(summary.lines.map((l) => l.profit)).toEqual([2000, 3000]);
    expect(
      documentProfitSummary(items, { discount: 1000, commission: 500 })
        .finalProfit,
    ).toBe(3500);
  });

  it('el % es el margen del área: base 33.338, error 10.001, área 200 % → 200 %', () => {
    // Costo 43.339 (base + error), precio 110.015 = 33.338 × 3 + 10.001.
    const item = line({
      quantity: 2,
      unitCost: 43339,
      unitPrice: 110015,
      unitMarginBase: 33338,
    });
    expect(linePercent(item)).toBeCloseTo(200, 6);
    // La ganancia real queda en $.
    expect(documentProfitSummary([item]).lines[0].profit).toBe(133352);
    // Editar el % muestra ese % (§16.6).
    const edited = applyLinePercent(item, 150);
    expect(edited.unitPrice).toBe(93346);
    expect(linePercent(edited)).toBeCloseTo(150, 6);
    expect(documentProfitSummary([item]).marginBase).toBe(66676);
    // Sin base, el % sigue sobre el costo.
    expect(
      linePercent(line({ unitCost: 1000, unitPrice: 2500 })),
    ).toBeCloseTo(150, 6);
  });
});
