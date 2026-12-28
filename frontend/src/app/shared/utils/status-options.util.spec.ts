import { Order, OrderStatus, Quote, QuoteStatus } from '../../core/models';
import { STATUS_ICON_PATHS } from '../../components/status-icon/status-icon.component';
import { orderStatusOptions, quoteStatusOptions } from './status-options.util';

const quote = (patch: Partial<Quote>): Quote =>
  ({
    id: 'quo-1',
    status: QuoteStatus.BORRADOR,
    customerId: 'cust-1',
    items: [{ productId: 'prod-1' }],
    quotedAt: new Date().toISOString(),
    ...patch,
  }) as Quote;

const ids = (options: { id: string }[]) => options.map((option) => option.id);
const find = (q: Quote, id: string) =>
  quoteStatusOptions(q).find((option) => option.id === id);

describe('quoteStatusOptions', () => {
  it('borrador: enviar va primero y destacado', () => {
    const options = quoteStatusOptions(quote({}));
    expect(ids(options)).toEqual(['enviado', 'aceptado', 'rechazado', 'cancelado']);
    expect(options.filter((o) => o.primary).map((o) => o.id)).toEqual(['enviado']);
    expect(options.some((o) => o.disabled)).toBeFalse();
  });

  it('enviado: aceptar va primero', () => {
    const options = quoteStatusOptions(quote({ status: QuoteStatus.ENVIADO }));
    expect(options[0]).toEqual(jasmine.objectContaining({ id: 'aceptado', primary: true }));
  });

  it('dice por qué no se puede', () => {
    expect(find(quote({ customerId: undefined }), 'enviado')).toEqual(
      jasmine.objectContaining({ disabled: true, hint: 'Falta el cliente' }),
    );
    expect(find(quote({ items: [] }), 'aceptado')?.hint).toContain('línea');
    const old = quote({ status: QuoteStatus.ENVIADO, quotedAt: '2020-01-01T12:00:00.000Z' });
    expect(find(old, 'aceptado')?.hint).toContain('vencido');
    expect(find(old, 'rechazado')?.disabled).toBeFalsy();
  });

  it('cerrados: rechazado reabre, aceptado lleva al pedido, cancelado nada', () => {
    expect(ids(quoteStatusOptions(quote({ status: QuoteStatus.RECHAZADO })))).toEqual(['borrador']);
    expect(ids(quoteStatusOptions(quote({ status: QuoteStatus.ACEPTADO, orderId: 'ord-1' })))).toEqual(['ver-pedido']);
    expect(quoteStatusOptions(quote({ status: QuoteStatus.CANCELADO }))).toEqual([]);
  });
});

describe('orderStatusOptions', () => {
  const of = (status: OrderStatus) => ids(orderStatusOptions({ status } as Order));

  it('ofrece solo los pasos posibles', () => {
    expect(of(OrderStatus.PENDIENTE)).toEqual(['empezar', 'terminar', 'entregar', 'cancelar']);
    expect(of(OrderStatus.EN_PROGRESO)).toEqual(['terminar', 'entregar', 'cancelar']);
    expect(of(OrderStatus.TERMINADO)).toEqual(['entregar', 'cancelar']);
    expect(of(OrderStatus.PARCIALMENTE_ENTREGADO)).toEqual(['entregar', 'cancelar']);
    expect(of(OrderStatus.CANCELADO)).toEqual(['reabrir']);
    expect(of(OrderStatus.ENTREGADO)).toEqual([]);
  });
});

it('cada paso de estado tiene su ícono', () => {
  const steps = [
    ...Object.values(OrderStatus).flatMap((status) => orderStatusOptions({ status } as Order)),
    ...Object.values(QuoteStatus).flatMap((status) => quoteStatusOptions(quote({ status, orderId: 'ord-1' }))),
  ];
  expect(steps.filter((step) => !STATUS_ICON_PATHS[step.id]).map((step) => step.id)).toEqual([]);
});
