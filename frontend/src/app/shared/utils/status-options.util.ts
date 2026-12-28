import type { StatusMenuOption } from '../../components/status-menu/status-menu.component';
import { Order, OrderStatus, Quote, QuoteStatus } from '../../core/models';
import { isQuoteExpired } from './quote-validity.util';

export type OrderStatusAction =
  | 'empezar'
  | 'terminar'
  | 'entregar'
  | 'cancelar'
  | 'reabrir';

export const QUOTE_VIEW_ORDER = 'ver-pedido';

/** Pasos posibles según el estado del pedido (§13). El más común va primero. */
export function orderStatusOptions(
  order: Pick<Order, 'status'>,
): StatusMenuOption[] {
  const start: StatusMenuOption = {
    id: 'empezar',
    label: 'Empezar',
    hint: 'Pone sus tareas en progreso',
    primary: true,
  };
  const finish: StatusMenuOption = {
    id: 'terminar',
    label: 'Terminar',
    hint: 'Da por terminadas sus tareas',
  };
  const deliver: StatusMenuOption = {
    id: 'entregar',
    label: 'Entregar todo',
    hint: 'Registra la entrega completa',
  };
  const cancel: StatusMenuOption = {
    id: 'cancelar',
    label: 'Cancelar pedido',
    danger: true,
  };
  switch (order.status) {
    case OrderStatus.PENDIENTE:
      return [start, finish, deliver, cancel];
    case OrderStatus.EN_PROGRESO:
      return [{ ...finish, primary: true }, deliver, cancel];
    case OrderStatus.TERMINADO:
      return [{ ...deliver, primary: true }, cancel];
    case OrderStatus.PARCIALMENTE_ENTREGADO:
      return [
        {
          ...deliver,
          label: 'Entregar lo que falta',
          hint: 'Completa la entrega',
          primary: true,
        },
        cancel,
      ];
    case OrderStatus.CANCELADO:
      return [
        {
          id: 'reabrir',
          label: 'Reabrir pedido',
          hint: 'Sus tareas canceladas vuelven a pendiente',
          primary: true,
        },
      ];
    default:
      return [];
  }
}

/** Pasos posibles según el estado del presupuesto (§5, §25.4). */
export function quoteStatusOptions(quote: Quote): StatusMenuOption[] {
  const missing = !quote.customerId
    ? 'Falta el cliente'
    : !quote.items?.length
      ? 'Falta agregar al menos una línea'
      : null;
  const blockedAccept =
    missing ??
    (isQuoteExpired(quote) ? 'Está vencido: hay que renovarlo antes' : null);

  const accept: StatusMenuOption = {
    id: QuoteStatus.ACEPTADO,
    label: 'Aceptar y crear pedido',
    ...blocked(blockedAccept),
  };
  const reject: StatusMenuOption = {
    id: QuoteStatus.RECHAZADO,
    label: 'Rechazado por el cliente',
  };
  const cancel: StatusMenuOption = {
    id: QuoteStatus.CANCELADO,
    label: 'Cancelar presupuesto',
    danger: true,
  };
  const draft: StatusMenuOption = {
    id: QuoteStatus.BORRADOR,
    label: 'Volver a borrador',
  };

  switch (quote.status) {
    case QuoteStatus.BORRADOR:
      return [
        {
          id: QuoteStatus.ENVIADO,
          label: 'Marcar como enviado',
          primary: true,
          ...blocked(missing),
        },
        accept,
        reject,
        cancel,
      ];
    case QuoteStatus.ENVIADO:
      return [{ ...accept, primary: true }, draft, reject, cancel];
    case QuoteStatus.RECHAZADO:
      return [{ ...draft, primary: true }];
    case QuoteStatus.ACEPTADO:
      return quote.orderId
        ? [{ id: QUOTE_VIEW_ORDER, label: 'Ver pedido', primary: true }]
        : [];
    default:
      return [];
  }
}

function blocked(reason: string | null): Partial<StatusMenuOption> {
  return reason ? { disabled: true, hint: reason } : {};
}
