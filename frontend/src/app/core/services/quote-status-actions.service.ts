import type { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { FormDialogService } from '../../modals/form-dialog.service';
import { extractApiErrorMessage } from '../../shared/utils/api-error';
import { isQuoteExpired } from '../../shared/utils/quote-validity.util';
import {
  QUOTE_VIEW_ORDER,
  quoteStatusOptions,
} from '../../shared/utils/status-options.util';
import { Quote, QuoteStatus } from '../models';
import { QuotesService } from './quotes.service';

/** Cambia el estado de un presupuesto, con sus confirmaciones y avisos. */
@Injectable({ providedIn: 'root' })
export class QuoteStatusActionsService {
  private readonly quotes = inject(QuotesService);
  private readonly dialogs = inject(FormDialogService);
  private readonly router = inject(Router);
  private running = false;

  /** Devuelve el presupuesto actualizado, o `null` si no cambió. */
  async run(quote: Quote, action: string): Promise<Quote | null> {
    if (action === QUOTE_VIEW_ORDER) {
      if (quote.orderId) this.openOrder(quote.orderId);
      return null;
    }
    const option = quoteStatusOptions(quote).find((item) => item.id === action);
    if (this.running || !option || option.disabled) return null;
    this.running = true;
    try {
      const status = action as QuoteStatus;
      if (!(await this.confirmChange(quote, status))) return null;
      const updated = await firstValueFrom(
        this.quotes.updateQuoteStatus(quote.id, status),
      );
      if (updated.orderId) this.openOrder(updated.orderId);
      return updated;
    } catch (error) {
      await firstValueFrom(
        this.dialogs.openConfirm({
          title: 'No se pudo actualizar',
          message: extractApiErrorMessage(error as HttpErrorResponse, 'No se pudo actualizar el estado'),
          confirmLabel: 'Entendido',
          alertOnly: true,
        }),
        { defaultValue: false },
      );
      return null;
    } finally {
      this.running = false;
    }
  }

  /** Aceptar y cancelar no se deshacen: piden confirmación. */
  private confirmChange(quote: Quote, status: QuoteStatus): Promise<boolean> {
    if (status === QuoteStatus.ACEPTADO) {
      const createsProduct = quote.items.some((item) => !item.productId);
      return this.confirm({
        title: 'Aceptar presupuesto',
        message: createsProduct
          ? 'Aceptar crea el pedido y, si la línea no tiene producto de catálogo, un producto sin publicar. ¿Seguir?'
          : 'Aceptar crea el pedido a partir de este presupuesto. ¿Seguir?',
        confirmLabel: 'Aceptar',
      });
    }
    if (status === QuoteStatus.CANCELADO) {
      return this.confirm({
        title: 'Cancelar presupuesto',
        message: `El presupuesto ${quote.id} queda cancelado y no se puede reabrir. ¿Cancelar igual?`,
        confirmLabel: 'Cancelar presupuesto',
        cancelLabel: 'Volver',
        confirmVariant: 'delete',
      });
    }
    return Promise.resolve(true);
  }

  private confirm(
    data: Parameters<FormDialogService['openConfirm']>[0],
  ): Promise<boolean> {
    return firstValueFrom(this.dialogs.openConfirm(data), {
      defaultValue: false,
    });
  }

  private openOrder(orderId: string): void {
    void this.router.navigate(['/pedidos', orderId]);
  }
}
