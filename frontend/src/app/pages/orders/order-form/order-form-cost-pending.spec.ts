import { TestBed } from '@angular/core/testing';
import { OrderLineDraft, Product, ServiceType } from '../../../core/models';
import { hasNoMaterial } from '../../../shared/utils/order-fdm-quote.util';
import { isLineCostPending } from './order-form-line-profit.util';
import { OrderFormOrderSummaryComponent } from './order-form-order-summary/order-form-order-summary.component';

describe('Pedido y presupuesto con un producto sin costo (§29.6)', () => {
  const pending = { id: 'p1', name: 'Tateti', costPending: true } as unknown as Product;
  const line = (patch: Partial<OrderLineDraft> = {}) =>
    ({
      serviceType: ServiceType.IMPRESION_3D,
      productId: 'p1',
      quantity: 1,
      ...patch,
    }) as OrderLineDraft;

  it('falta el costo solo mientras nadie lo cargó en la línea', () => {
    expect(isLineCostPending(line(), [pending], 0)).toBeTrue();
    expect(isLineCostPending(line(), [pending], 500)).toBeFalse();
    expect(isLineCostPending(line({ productId: '' }), [pending], 0)).toBeFalse();
    expect(
      isLineCostPending(line(), [{ ...pending, costPending: false }], 0),
    ).toBeFalse();
  });

  it('sin material ni gramos no hay tipo que mostrar', () => {
    expect(hasNoMaterial(line(), pending)).toBeTrue();
    expect(hasNoMaterial(line({ grams: 30 }), pending)).toBeFalse();
    expect(
      hasNoMaterial(line(), { ...pending, filamentType: 'petg' } as unknown as Product),
    ).toBeFalse();
    expect(hasNoMaterial(line(), undefined)).toBeFalse();
  });

  it('el resumen no muestra costo ni ganancia y avisa', () => {
    const fixture = TestBed.createComponent(OrderFormOrderSummaryComponent);
    const set = (name: string, value: unknown) =>
      fixture.componentRef.setInput(name, value);
    set('rows', [
      {
        label: 'Tateti',
        cost: 0,
        percent: null,
        total: 16000,
        percentEditable: false,
        negative: false,
        costPending: true,
      },
    ]);
    set('total', 16000);
    set('profit', 16000);
    set('listProfit', 16000);
    set('costPending', true);
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const text = root.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Falta completar costo');
    expect(text).toContain('la ganancia no se puede calcular completa');
    expect(text).toContain('Ganancia final —');
    expect(text).toContain('A precio de lista ganarías—');
  });
});
