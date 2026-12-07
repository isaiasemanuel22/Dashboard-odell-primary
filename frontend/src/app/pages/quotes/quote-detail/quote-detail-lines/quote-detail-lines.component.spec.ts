import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Quote, QuoteItem, QuoteStatus, ServiceType } from '../../../../core/models';
import { QuoteDetailLinesComponent } from './quote-detail-lines.component';

describe('QuoteDetailLinesComponent: costo, % y total (§16.6)', () => {
  const item: QuoteItem = {
    serviceType: ServiceType.IMPRESION_3D,
    productName: 'Pieza',
    quantity: 2,
    unitPrice: 150,
    unitCost: 100,
  };

  function create(editable: boolean) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(QuoteDetailLinesComponent);
    fixture.componentRef.setInput('quote', {
      id: 'q1',
      status: QuoteStatus.BORRADOR,
      items: [item],
      total: 270,
      discountPercent: 10,
    } as unknown as Quote);
    fixture.componentRef.setInput('editable', editable);
    fixture.detectChanges();
    return fixture;
  }

  it('las columnas son Costo, % y Total al final', () => {
    const { componentInstance } = create(true);
    expect(componentInstance.lineColumns.map((c) => c.key).slice(-3)).toEqual([
      'cost',
      'percent',
      'total',
    ]);
  });

  it('el resumen separa subtotal y descuento', () => {
    const { componentInstance } = create(true);
    const summary = componentInstance.profitSummary;
    expect(summary.subtotal).toBe(300);
    expect(summary.discount).toBe(30);
    expect(summary.finalProfit).toBe(70);
  });

  it('emite la línea con el % nuevo aplicado', () => {
    const { componentInstance } = create(true);
    const emitted: unknown[] = [];
    componentInstance.lineChange.subscribe((e) => emitted.push(e));
    componentInstance.onPercent(item, 100);
    const edit = emitted[0] as { next: QuoteItem };
    expect(edit.next.unitPrice).toBe(200);
    expect(edit.next.unitPriceManual).toBeTrue();
  });
});
