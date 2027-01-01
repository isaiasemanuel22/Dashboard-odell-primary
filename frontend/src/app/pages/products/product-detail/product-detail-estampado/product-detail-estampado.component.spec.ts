import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';
import {
  Characteristic,
  ProductEstampado,
  ProductType,
} from '../../../../core/models';
import { ImpresosService } from '../../../../core/services/impresos.service';
import { SuppliesFacade } from '../../../../store/supplies/supplies.facade';
import { ProductDetailEstampadoComponent } from './product-detail-estampado.component';

describe('Ficha del producto: nombre del insumo (§31)', () => {
  const render = (fixed: boolean): string => {
    const supply = {
      id: 's1',
      name: 'Remera spum',
      unit: 'unidad',
      characteristics: [{ characteristicId: 'talle', optionId: 'l' }],
      characteristicsLabel: 'L',
    };
    TestBed.configureTestingModule({
      imports: [ProductDetailEstampadoComponent],
      providers: [
        { provide: ImpresosService, useValue: { getImpresos: () => of([]) } },
        { provide: SuppliesFacade, useValue: { load: () => undefined } },
        { provide: Store, useValue: { selectSignal: () => () => [supply] } },
      ],
    });
    const fixture = TestBed.createComponent(ProductDetailEstampadoComponent);
    fixture.componentRef.setInput('product', {
      id: 'p1',
      type: ProductType.ESTAMPADO,
      supplies: [{ id: 'l1', supplyId: 's1', quantity: 1, fixed }],
    } as unknown as ProductEstampado);
    fixture.componentRef.setInput('characteristics', [
      {
        id: 'talle',
        name: 'Talle',
        options: [{ id: 'l', label: 'L' }],
        forProducts: true,
        chosenOnSale: true,
      } as unknown as Characteristic,
    ]);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  };

  it('dice «todos los talles» si el insumo es para todos', () => {
    expect(render(false)).toContain('Remera spum · todos los talles');
  });

  it('dice el talle si es «solo» ese', () => {
    const text = render(true);
    expect(text).toContain('Remera spum · L');
    expect(text).not.toContain('todos los talles');
  });
});
