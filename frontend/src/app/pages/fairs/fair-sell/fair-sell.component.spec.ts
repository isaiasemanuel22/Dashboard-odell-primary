import {
  TestBed,
  fakeAsync,
  tick,
  discardPeriodicTasks,
} from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { LayoutUiService } from '../../../layout/layout-ui.service';
import {
  FairDetail,
  MercadoPagoStatus,
  PaymentLink,
  PaymentMethod,
  Product,
} from '../../../core/models';
import { FairsService } from '../../../core/services/fairs.service';
import { MercadoPagoService } from '../../../core/services/mercado-pago.service';
import { ProductsService } from '../../../core/services/products.service';
import { SalesService } from '../../../core/services/sales.service';
import { SettingsService } from '../../../core/services/settings.service';
import { FairSellComponent } from './fair-sell.component';

const product = {
  id: 'p1',
  name: 'Taza',
  price: 1000,
  stock: 10,
  finishedStock: 10,
  stockOverview: { physical: 10, reserved: 0, available: 10 },
} as unknown as Product;

const fair = {
  id: 'f1',
  name: 'Feria',
  date: '2026-11-21',
  status: 'open',
  sold: 0,
  salesCount: 0,
} as unknown as FairDetail;

function link(status: PaymentLink['status']): PaymentLink {
  return {
    id: 'pl-1',
    kind: 'fair_sale',
    refId: 'f1',
    amount: 2000,
    deposit: false,
    status,
    url: null,
    qrData: '00020101021243650016com.mercadolibre',
    expiresAt: '2026-11-21T15:00:00-03:00',
    paidAt: null,
    mpPaymentId: null,
    fee: null,
    resultRefId: null,
    error: null,
    createdAt: '2026-11-21T14:45:00-03:00',
  };
}

describe('FairSellComponent con QR de Mercado Pago', () => {
  const mp = {
    status: jasmine.createSpy('status'),
    createFairQr: jasmine.createSpy('createFairQr'),
    getLink: jasmine.createSpy('getLink'),
    cancelLink: jasmine.createSpy('cancelLink'),
  };
  const sales = { createRetailSale: jasmine.createSpy('createRetailSale') };

  function setup(status: Partial<MercadoPagoStatus>) {
    Object.values(mp).forEach((s) => s.calls.reset());
    sales.createRetailSale.calls.reset();
    mp.status.and.returnValue(
      of({ connected: true, qrReady: true, ...status } as MercadoPagoStatus),
    );
    TestBed.configureTestingModule({
      imports: [FairSellComponent],
      providers: [
        provideRouter([]),
        { provide: MercadoPagoService, useValue: mp },
        { provide: SalesService, useValue: sales },
        { provide: FairsService, useValue: { get: () => of(fair) } },
        {
          provide: ProductsService,
          useValue: { getProducts: () => of([product]) },
        },
        {
          provide: SettingsService,
          useValue: { watchGeneralSettings: () => of(null) },
        },
        {
          provide: LayoutUiService,
          useValue: {
            registerPageBar: () => undefined,
            unregisterPageBar: () => undefined,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(FairSellComponent);
    fixture.detectChanges();
    const cmp = fixture.componentInstance;
    cmp.add(product);
    cmp.add(product);
    cmp.method.set(PaymentMethod.MERCADO_PAGO);
    return { fixture, cmp };
  }

  it('pendiente → pagado: muestra el QR, consulta cada 3 s y cobra', fakeAsync(() => {
    mp.createFairQr.and.returnValue(of(link('pending')));
    mp.getLink.and.returnValues(of(link('pending')), of(link('paid')));
    const { fixture, cmp } = setup({});
    expect(cmp.qrMode()).toBeTrue();
    cmp.charge();
    tick();
    expect(mp.createFairQr).toHaveBeenCalledWith({
      items: [{ productId: 'p1', quantity: 2, unitPrice: 1000 }],
      fairId: cmp.fairId,
    });
    expect(cmp.qr()).not.toBeNull();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Esperando pago');
    tick(3000);
    expect(cmp.qr()).not.toBeNull();
    tick(3000);
    expect(cmp.qr()).toBeNull();
    expect(cmp.units()).toBe(0);
    expect(cmp.message()).toContain('Venta cobrada');
    expect(sales.createRetailSale).not.toHaveBeenCalled();
    tick(10000);
    expect(mp.getLink).toHaveBeenCalledTimes(2);
    discardPeriodicTasks();
  }));

  it('cancelar anula el link, corta la consulta y conserva el carrito', fakeAsync(() => {
    mp.createFairQr.and.returnValue(of(link('pending')));
    mp.getLink.and.returnValue(of(link('pending')));
    mp.cancelLink.and.returnValue(of(link('cancelled')));
    const { cmp } = setup({});
    cmp.charge();
    tick();
    cmp.cancelQr();
    expect(mp.cancelLink).toHaveBeenCalledWith('pl-1');
    expect(cmp.qr()).toBeNull();
    expect(cmp.units()).toBe(2);
    tick(10000);
    expect(mp.getLink).not.toHaveBeenCalled();
  }));

  it('vencido: avisa y vuelve a la venta', fakeAsync(() => {
    mp.createFairQr.and.returnValue(of(link('pending')));
    mp.getLink.and.returnValue(of(link('expired')));
    const { cmp } = setup({});
    cmp.charge();
    tick();
    tick(3000);
    expect(cmp.qr()).toBeNull();
    expect(cmp.error()).toContain('venció');
    expect(cmp.units()).toBe(2);
    discardPeriodicTasks();
  }));

  it('error al generar el QR se muestra', fakeAsync(() => {
    mp.createFairQr.and.returnValue(
      throwError(() => ({ error: { message: 'Mercado Pago no respondió' } })),
    );
    const { cmp } = setup({});
    cmp.charge();
    tick();
    expect(cmp.qr()).toBeNull();
    expect(cmp.error()).toBe('Mercado Pago no respondió');
  }));

  it('sin conexión o sin QR listo: cobra a mano como siempre', fakeAsync(() => {
    sales.createRetailSale.and.returnValue(of({}));
    const { cmp } = setup({ connected: false });
    expect(cmp.qrMode()).toBeFalse();
    cmp.charge();
    tick();
    expect(mp.createFairQr).not.toHaveBeenCalled();
    expect(sales.createRetailSale).toHaveBeenCalled();
    expect(cmp.message()).toContain('Venta cobrada');
  }));
});
