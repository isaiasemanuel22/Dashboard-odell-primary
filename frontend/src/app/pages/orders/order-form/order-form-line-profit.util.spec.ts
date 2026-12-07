import { OrderLineDraft, ServiceType } from '../../../core/models';
import {
  applyLinePercent,
  applyLineTotal,
  lineProfit,
} from '../../../shared/utils/line-profit.util';
import {
  toLineProfitInput,
  writeLineProfitToLine,
} from './order-form-line-profit.util';

function line(partial: Partial<OrderLineDraft>): OrderLineDraft {
  return {
    serviceType: ServiceType.IMPRESION_3D,
    quantity: 2,
    unitPrice: 100,
    unitCost: 40,
    ...partial,
  } as OrderLineDraft;
}

describe('order-form-line-profit.util', () => {
  it('calcula costo, % y total de una línea común', () => {
    const l = line({});
    const view = lineProfit(toLineProfitInput(l, 40, 100));
    expect(view.cost).toBe(80);
    expect(view.total).toBe(200);
    expect(view.percent).toBeCloseTo(150);
  });

  it('editar el % deja precio manual y sin lista', () => {
    const l = line({ listUnitPrice: 90 });
    const next = applyLinePercent(toLineProfitInput(l, 40, 100), 100);
    writeLineProfitToLine(l, next);
    expect(l.unitPrice).toBe(80);
    expect(l.unitPriceManual).toBe(true);
    expect(l.listUnitPrice).toBeUndefined();
  });

  it('editar el total reparte por cantidad', () => {
    const l = line({});
    writeLineProfitToLine(
      l,
      applyLineTotal(toLineProfitInput(l, 40, 100), 300),
    );
    expect(l.unitPrice).toBe(150);
  });

  it('diseño sin impresión: el total es el precio de diseño', () => {
    const l = line({
      serviceType: ServiceType.DISENO_GRAFICO,
      quantity: 1,
      unitPrice: 500,
      designUnitPrice: 500,
      unitCost: 200,
    });
    writeLineProfitToLine(
      l,
      applyLineTotal(toLineProfitInput(l, 200, 500), 800),
    );
    expect(l.designUnitPrice).toBe(800);
    expect(l.unitPrice).toBe(800);
  });

  it('servicio de un tercero copia el precio al costo si estaba vacío', () => {
    const l = line({
      serviceType: ServiceType.SERVICIO_TERCERO,
      unitPrice: 0,
      unitCost: 0,
      quantity: 1,
    });
    writeLineProfitToLine(
      l,
      applyLineTotal(toLineProfitInput(l, 0, 0), 1000),
    );
    expect(l.unitCost).toBe(1000);
    expect(l.unitPrice).toBe(1000);
  });
});
