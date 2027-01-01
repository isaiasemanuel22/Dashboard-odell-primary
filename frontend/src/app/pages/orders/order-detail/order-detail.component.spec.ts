import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideStore } from '@ngrx/store';
import { Order, OrderItem, OrderStatus, ServiceType } from '../../../core/models';
import { PhotoViewerService } from '../../../components/photo-viewer/photo-viewer.service';
import { OrderDetailComponent } from './order-detail.component';

describe('OrderDetailComponent: costo, % y total por línea (§16.6)', () => {
  let component: OrderDetailComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideStore({}),
      ],
    });
    component = TestBed.createComponent(OrderDetailComponent).componentInstance;
  });

  const item = (unitPrice: number, unitCost: number, quantity = 1): OrderItem =>
    ({
      serviceType: ServiceType.IMPRESION_3D,
      productName: 'Pieza',
      quantity,
      unitPrice,
      unitCost,
    }) as unknown as OrderItem;

  const order = (status: OrderStatus, items: OrderItem[]): Order =>
    ({ id: 'o1', status, items, total: 0 }) as unknown as Order;

  it('la imagen de la descripción abre el visor y salir lo cierra', () => {
    const viewer = TestBed.inject(PhotoViewerService);
    const open = spyOn(viewer, 'open');
    const close = spyOn(viewer, 'close');
    const description = document.createElement('div');
    description.className = 'order-description';
    const image = document.createElement('img');
    image.src = 'data:,foto';
    description.appendChild(image);

    component.onDescriptionClick({ target: image } as unknown as MouseEvent);
    expect(open).toHaveBeenCalledOnceWith(['data:,foto'], 0, 'la descripción');

    component.ngOnDestroy();
    expect(close).toHaveBeenCalled();
  });

  it('la tabla tiene Costo, % y Total en lugar de Margen total', () => {
    const keys = component.lineColumns.map((c) => c.key);
    expect(keys).not.toContain('margin');
    expect(keys.slice(-3)).toEqual(['cost', 'percent', 'total']);
  });

  it('costo, % y total salen de line-profit', () => {
    const profit = component.lineProfitOf(item(150, 100, 2));
    expect(profit.cost).toBe(200);
    expect(profit.total).toBe(300);
    expect(profit.percent).toBe(50);
  });

  it('sin costo el % no se edita', () => {
    expect(component.linePercentEditable(item(150, 0))).toBeFalse();
    expect(component.linePercentEditable(item(150, 100))).toBeTrue();
  });

  it('se edita mientras no esté entregado ni cancelado', () => {
    component.order = order(OrderStatus.PENDIENTE, []);
    expect(component.canEditLines).toBeTrue();
    component.order = order(OrderStatus.ENTREGADO, []);
    expect(component.canEditLines).toBeFalse();
    component.order = order(OrderStatus.CANCELADO, []);
    expect(component.canEditLines).toBeFalse();
  });

  it('marca el costo pendiente solo con costo 0 y producto sin costo', () => {
    (component as unknown as { products: unknown[] }).products = [
      { id: 'p1', costPending: true },
    ];
    const line = (unitCost: number) =>
      ({ ...item(150, unitCost), productId: 'p1' }) as OrderItem;
    component.order = order(OrderStatus.PENDIENTE, [line(0)]);
    expect(component.costPending).toBeTrue();
    expect(component.lineCostPending(line(100))).toBeFalse();
    expect(component.lineCostPending(item(150, 0))).toBeFalse();
  });

  it('el resumen separa subtotal, descuento y ganancia final', () => {
    component.order = {
      ...order(OrderStatus.PENDIENTE, [item(1000, 400, 1)]),
      discountPercent: 10,
    } as Order;
    const summary = component.profitSummary;
    expect(summary.subtotal).toBe(1000);
    expect(summary.discount).toBe(100);
    expect(summary.total).toBe(900);
    expect(summary.finalProfit).toBe(500);
  });
});
