import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideStore } from '@ngrx/store';
import { of } from 'rxjs';
import { Order, OrderStatus } from '../../core/models';
import { BreakpointService } from '../../core/services/breakpoint.service';
import { OrdersService } from '../../core/services/orders.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { OrdersComponent } from './orders.component';

describe('OrdersComponent: ?filtro=atrasados en escritorio (E148)', () => {
  const order = (id: string, status: OrderStatus, dueDate: string) =>
    ({
      id,
      status,
      dueDate,
      createdAt: '2020-01-01T12:00:00.000Z',
      customerName: id,
      items: [],
    }) as unknown as Order;
  let service: jasmine.SpyObj<OrdersService>;
  let component: OrdersComponent;

  beforeEach(() => {
    service = jasmine.createSpyObj<OrdersService>('OrdersService', ['getOrders']);
    service.getOrders.and.returnValue(
      of([
        order('pendiente', OrderStatus.PENDIENTE, '2020-01-10'),
        order('terminado', OrderStatus.TERMINADO, '2020-01-10'),
        order('entregado', OrderStatus.ENTREGADO, '2020-01-10'),
        order('a-tiempo', OrderStatus.PENDIENTE, '2999-01-10'),
      ]),
    );
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideStore({}),
        { provide: OrdersService, useValue: service },
        { provide: BreakpointService, useValue: { isMobile: () => false } },
        {
          provide: RealtimeService,
          useValue: { bindSmartReload: () => undefined },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({ filtro: 'atrasados' }) },
          },
        },
      ],
    });
    component = TestBed.createComponent(OrdersComponent).componentInstance;
    component.ngOnInit();
  });

  it('pide todos los estados e incluye los terminados sin entregar', () => {
    expect(service.getOrders).toHaveBeenCalledWith({});
    expect(component.filteredOrders.map((item) => item.id).sort()).toEqual([
      'pendiente',
      'terminado',
    ]);
  });

  it('al elegir «Abiertos» deja de filtrar por atrasados', () => {
    component.applyDesktopFilters({ status: 'abiertos', service: 'all' });

    expect(component.overdueOnly).toBeFalse();
    expect(service.getOrders).toHaveBeenCalledWith({ openOnly: true });
  });
});
