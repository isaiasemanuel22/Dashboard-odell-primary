import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MercadoPagoStatus, PaymentLink } from '../../core/models';
import { MercadoPagoService } from '../../core/services/mercado-pago.service';
import { PaymentLinkPanelComponent } from './payment-link-panel.component';

const STATUS_OK: MercadoPagoStatus = {
  connected: true,
  accessTokenConfigured: true,
  webhookSecretConfigured: true,
  databaseConfigured: true,
  qrReady: false,
  webhookUrl: 'https://x/api/mercadopago/webhook',
};

function link(partial: Partial<PaymentLink>): PaymentLink {
  return {
    id: 'pl-1',
    kind: 'order',
    refId: 'ord-1',
    amount: 5000,
    deposit: false,
    status: 'pending',
    url: 'https://mpago.la/abc',
    qrData: null,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    paidAt: null,
    mpPaymentId: null,
    fee: null,
    resultRefId: null,
    error: null,
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

describe('PaymentLinkPanelComponent', () => {
  let fixture: ComponentFixture<PaymentLinkPanelComponent>;
  let links: PaymentLink[];
  let status: MercadoPagoStatus;

  function setup(): void {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MercadoPagoService,
          useValue: {
            status: () => of(status),
            listLinks: () => of(links),
            createLink: jasmine.createSpy('createLink').and.returnValue(of(link({}))),
            cancelLink: jasmine.createSpy('cancelLink').and.returnValue(of(link({ status: 'cancelled' }))),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(PaymentLinkPanelComponent);
    fixture.componentRef.setInput('kind', 'order');
    fixture.componentRef.setInput('refId', 'ord-1');
    fixture.componentRef.setInput('suggestedAmount', 8000);
    fixture.componentRef.setInput('maxAmount', 8000);
    fixture.componentRef.setInput('showDeposit', true);
    fixture.detectChanges();
  }

  const text = (): string => fixture.nativeElement.textContent as string;
  const generateBtn = (): HTMLButtonElement | undefined =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Generar'));

  beforeEach(() => {
    status = STATUS_OK;
    links = [];
  });

  it('sin conectar: avisa qué falta y deshabilita Generar', () => {
    status = { ...STATUS_OK, connected: false, accessTokenConfigured: false };
    setup();
    expect(text()).toContain('Sin conectar');
    expect(text()).toContain('MP_ACCESS_TOKEN');
    expect(generateBtn()?.disabled).toBeTrue();
  });

  it('sin link: propone el monto y deja generar', () => {
    setup();
    expect(fixture.componentInstance.amount).toBe(8000);
    expect(generateBtn()?.disabled).toBeFalse();
    generateBtn()!.click();
    const svc = TestBed.inject(MercadoPagoService) as unknown as {
      createLink: jasmine.Spy;
    };
    expect(svc.createLink).toHaveBeenCalledWith({
      kind: 'order',
      refId: 'ord-1',
      amount: 8000,
      deposit: false,
    });
  });

  it('pendiente: muestra el link vigente con Copiar y Cancelar', () => {
    links = [link({})];
    setup();
    expect(text()).toContain('Pendiente');
    expect(text()).toContain('Copiar');
    expect(text()).toContain('Cancelar');
    expect(generateBtn()).toBeUndefined();
  });

  it('pagado: lo lista en el historial con la comisión', () => {
    links = [link({ status: 'paid', paidAt: new Date().toISOString(), fee: 250 })];
    setup();
    expect(text()).toContain('Pagado');
    expect(text()).toContain('Comisión');
    expect(generateBtn()).toBeDefined();
  });

  it('vencido: un pendiente con fecha pasada cuenta como vencido', () => {
    links = [link({ expiresAt: new Date(Date.now() - 1000).toISOString() })];
    setup();
    expect(text()).toContain('Vencido');
    expect(fixture.componentInstance.active).toBeNull();
    expect(generateBtn()).toBeDefined();
  });

  it('rechaza un monto mayor al saldo', () => {
    setup();
    fixture.componentInstance.onAmountChange(9000);
    expect(fixture.componentInstance.canGenerate).toBeFalse();
  });
});
