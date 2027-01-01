import { Injectable, inject, signal } from '@angular/core';
import { Observable, Subscription, firstValueFrom } from 'rxjs';
import type { ConfirmDialogData } from '../../modals/confirm-dialog.component';
import { FormDialogService } from '../../modals/public-api';
import { extractApiErrorMessage } from '../../shared/utils/api-error';
import {
  TiendanubeProductPreview,
  TiendanubePublication,
  TiendanubeService,
} from './tiendanube.service';

export type TiendanubeAction = 'publish' | 'unpublish' | 'update';

export interface TiendanubeActionItem {
  action: TiendanubeAction;
  label: string;
}

export interface TiendanubeBusy {
  productId: string;
  action: TiendanubeAction;
  /** Texto de progreso; vacío mientras hay un diálogo abierto. */
  label: string;
}

const PUBLISH: TiendanubeActionItem = {
  action: 'publish',
  label: 'Publicar en Tiendanube',
};
const UNPUBLISH: TiendanubeActionItem = {
  action: 'unpublish',
  label: 'Despublicar de Tiendanube',
};
const UPDATE: TiendanubeActionItem = {
  action: 'update',
  label: 'Actualizar en Tiendanube',
};

// Listas fijas: se usan en bindings y no pueden cambiar de referencia.
const NO_ACTIONS: readonly TiendanubeActionItem[] = [];
const NOT_IN_STORE: readonly TiendanubeActionItem[] = [PUBLISH];
const HIDDEN: readonly TiendanubeActionItem[] = [PUBLISH, UPDATE];
const VISIBLE: readonly TiendanubeActionItem[] = [UNPUBLISH, UPDATE];

const ERROR_TITLES: Record<TiendanubeAction, string> = {
  publish: 'No se pudo publicar',
  unpublish: 'No se pudo despublicar',
  update: 'No se pudo actualizar',
};

interface StoreProductRef {
  id: string;
  name: string;
}

/**
 * Estado de los productos en Tiendanube y sus acciones (§29.6), compartido por
 * el listado y el detalle. No toca el «Publicado» de Odell.
 */
@Injectable({ providedIn: 'root' })
export class TiendanubePublicationService {
  private readonly api = inject(TiendanubeService);
  private readonly dialogs = inject(FormDialogService);

  private readonly rows = signal<ReadonlyMap<string, TiendanubePublication>>(
    new Map(),
  );
  readonly configured = signal(false);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly busy = signal<TiendanubeBusy | null>(null);

  private loaded = false;
  private request: Subscription | null = null;

  /** Sin `force` usa lo ya consultado; con `force` vuelve a preguntar. */
  load(force = false): void {
    if (!force && (this.loaded || this.loading())) return;
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(false);
    this.request = this.api.productsState().subscribe({
      next: ({ configured, products }) => {
        this.loaded = true;
        this.configured.set(configured);
        this.rows.set(new Map(products.map((row) => [row.productId, row])));
        this.loading.set(false);
      },
      error: () => {
        this.loaded = false;
        this.configured.set(false);
        this.rows.set(new Map());
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  stateOf(productId: string): TiendanubePublication | null {
    return this.configured() ? (this.rows().get(productId) ?? null) : null;
  }

  /** Para la etiqueta: null si no está en la tienda o no se sabe. */
  publishedOf(productId: string): boolean | null {
    return this.stateOf(productId)?.published ?? null;
  }

  /** Acciones disponibles; ninguna si no es admin o no hay estado confiable. */
  actionsFor(
    productId: string,
    admin: boolean,
  ): readonly TiendanubeActionItem[] {
    if (!admin || !this.configured() || this.error()) return NO_ACTIONS;
    const row = this.stateOf(productId);
    if (!row) return NOT_IN_STORE;
    return row.published ? VISIBLE : HIDDEN;
  }

  /**
   * Confirma y ejecuta la acción. Devuelve el aviso de éxito, o null si no se
   * hizo nada (cancelada, bloqueada, con error o ya había otra en curso).
   */
  async run(
    product: StoreProductRef,
    action: TiendanubeAction,
  ): Promise<string | null> {
    if (this.busy() || !this.configured()) return null;
    this.progress(product.id, action, '');
    try {
      switch (action) {
        case 'publish':
          return await this.publish(product);
        case 'unpublish':
          return await this.unpublish(product);
        case 'update':
          return await this.update(product);
      }
    } catch (error) {
      this.progress(product.id, action, '');
      this.load(true);
      await this.alert(
        ERROR_TITLES[action],
        extractApiErrorMessage(
          error as Parameters<typeof extractApiErrorMessage>[0],
          'No se pudo completar la acción en Tiendanube.',
        ),
      );
      return null;
    } finally {
      this.busy.set(null);
    }
  }

  private async publish(product: StoreProductRef): Promise<string | null> {
    const row = this.stateOf(product.id);
    if (row) return this.showHidden(product);

    const preview = await this.preview(product.id, 'publish');
    if (preview.inStore) {
      // Apareció en la tienda desde la última consulta.
      this.load(true);
      if (!preview.published) return this.showHidden(product);
      await this.alert(
        'Publicar en Tiendanube',
        `“${product.name}” ya está visible en Tiendanube.`,
      );
      return null;
    }
    if (preview.blockedReason) {
      await this.alert('No se puede publicar', preview.blockedReason);
      return null;
    }
    const stock = this.stockChoice(preview);
    const confirmed = await this.confirm({
      title: 'Publicar en Tiendanube',
      message: `Se va a crear “${product.name}” en Tiendanube y va a quedar visible.`,
      notes: preview.warnings,
      choice: stock.choice,
      confirmLabel: 'Publicar',
    });
    return confirmed ? this.sendPublish(product, stock.unlimited()) : null;
  }

  private async showHidden(product: StoreProductRef): Promise<string | null> {
    const confirmed = await this.confirm({
      title: 'Publicar en Tiendanube',
      message: `Se va a mostrar “${product.name}” en Tiendanube con los datos que ya tiene la tienda.`,
      confirmLabel: 'Publicar',
    });
    return confirmed ? this.sendPublish(product) : null;
  }

  private async sendPublish(
    product: StoreProductRef,
    unlimitedStock?: boolean,
  ): Promise<string> {
    await this.send(
      product.id,
      'publish',
      'Publicando…',
      this.api.publishProduct(product.id, unlimitedStock),
    );
    return `“${product.name}” se publicó en Tiendanube.`;
  }

  private async unpublish(product: StoreProductRef): Promise<string | null> {
    const confirmed = await this.confirm({
      title: 'Despublicar de Tiendanube',
      message: `Se va a ocultar “${product.name}” en Tiendanube. No se borra y podés volver a publicarlo.`,
      confirmLabel: 'Despublicar',
    });
    if (!confirmed) return null;
    await this.send(
      product.id,
      'unpublish',
      'Despublicando…',
      this.api.unpublishProduct(product.id),
    );
    return `“${product.name}” quedó oculto en Tiendanube.`;
  }

  private async update(product: StoreProductRef): Promise<string | null> {
    const preview = await this.preview(product.id, 'update');
    if (preview.blockedReason) {
      await this.alert('No se puede actualizar', preview.blockedReason);
      return null;
    }
    if (!preview.inStore) {
      this.load(true);
      await this.alert(
        'No se puede actualizar',
        `“${product.name}” ya no está en Tiendanube.`,
      );
      return null;
    }
    if (preview.published !== this.publishedOf(product.id)) this.load(true);
    const stock = this.stockChoice(preview);
    if (preview.changes.length === 0 && !stock.choice) {
      await this.alert(
        'Actualizar en Tiendanube',
        'Ya está al día en Tiendanube.',
        preview.warnings,
      );
      return null;
    }
    const lines = preview.changes.map((change) => ({
      label: change.label,
      value: `${change.from || '—'} → ${change.to || '—'}`,
    }));
    const confirmed = await this.confirm({
      title: 'Actualizar en Tiendanube',
      message: lines.length
        ? `Esto va a cambiar en “${product.name}” en Tiendanube:`
        : `Lo demás de “${product.name}” ya está al día en Tiendanube.`,
      lines,
      stackedLines: lines.some(
        ({ label, value }) => Math.max(label.length, value.length) > 32,
      ),
      notes: preview.warnings,
      choice: stock.choice,
      confirmLabel: 'Actualizar',
    });
    if (!confirmed) return null;
    await this.send(
      product.id,
      'update',
      'Actualizando…',
      this.api.updateStoreProduct(product.id, stock.unlimited()),
    );
    return `“${product.name}” se actualizó en Tiendanube.`;
  }

  /** Con stock 0 en Odell se pregunta cada vez qué va a la tienda (§29.6). */
  private stockChoice(preview: TiendanubeProductPreview): {
    choice?: ConfirmDialogData['choice'];
    unlimited: () => boolean | undefined;
  } {
    if (!preview.stockChoice) return { unlimited: () => undefined };
    const { current, options } = preview.stockChoice;
    // Arranca en lo que ya tiene la tienda; si no coincide, hay que elegir.
    let selected =
      current === '0' ? 'zero' : current === 'Sin límite' ? 'unlimited' : null;
    return {
      choice: {
        label:
          (options
            ? `En Odell tienen stock 0: ${options.join(', ')}.`
            : 'En Odell tiene stock 0.') +
          ' ¿Qué stock va a Tiendanube?' +
          (current === null ? '' : ` Hoy tiene: ${current.toLowerCase()}.`),
        options: [
          {
            value: 'zero',
            label: 'Stock 0',
            hint: 'No se va a poder comprar en la tienda.',
          },
          {
            value: 'unlimited',
            label: 'Sin límite',
            hint: 'Se puede comprar siempre, para vender a pedido.',
          },
        ],
        selected,
        onSelect: (value) => (selected = value),
      },
      unlimited: () => selected === 'unlimited',
    };
  }

  private async preview(
    productId: string,
    action: TiendanubeAction,
  ): Promise<TiendanubeProductPreview> {
    this.progress(productId, action, 'Consultando…');
    const preview = await firstValueFrom(this.api.productPreview(productId));
    this.progress(productId, action, '');
    return preview;
  }

  private async send(
    productId: string,
    action: TiendanubeAction,
    label: string,
    request: Observable<TiendanubePublication>,
  ): Promise<void> {
    this.progress(productId, action, label);
    const row = await firstValueFrom(request);
    this.rows.update((rows) => new Map(rows).set(row.productId, row));
    // Una consulta en vuelo traería la fila vieja: se vuelve a pedir.
    if (this.loading()) this.load(true);
  }

  private progress(
    productId: string,
    action: TiendanubeAction,
    label: string,
  ): void {
    this.busy.set({ productId, action, label });
  }

  private async confirm(data: ConfirmDialogData): Promise<boolean> {
    return !!(await firstValueFrom(this.dialogs.openConfirm(data), {
      defaultValue: false,
    }));
  }

  private async alert(
    title: string,
    message: string,
    notes?: string[],
  ): Promise<void> {
    await this.confirm({
      title,
      message,
      notes,
      confirmLabel: 'Entendido',
      alertOnly: true,
    });
  }
}
