import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';

/** El producto está en la tienda: visible u oculto (§29.6). */
@Component({
  selector: 'app-tiendanube-tag',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ published ? 'Tiendanube' : 'Tiendanube · oculto' }}`,
  host: { '[class.is-hidden]': '!published' },
  styles: [
    `
      @use '../../shared/styles/variables' as *;

      :host {
        display: inline-flex;
        align-self: flex-start;
        padding: 2px 9px;
        border-radius: 999px;
        background: $color-status-info-bg;
        color: $color-status-info-text;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.5;
      }

      :host.is-hidden {
        background: $color-status-neutral-bg;
        color: $color-text-label;
      }
    `,
  ],
})
export class TiendanubeTagComponent {
  @Input({ required: true }) published!: boolean;
}

/** Aviso discreto cuando no se pudo consultar el estado en la tienda. */
@Component({
  selector: 'app-tiendanube-error-notice',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span>No se pudo consultar Tiendanube.</span>
    <button type="button" (click)="retry.emit()">Reintentar</button>
  `,
  host: { role: 'status' },
  styles: [
    `
      @use '../../shared/styles/variables' as *;

      :host {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 10px;
        margin-bottom: 0.75rem;
        font-size: 13px;
        color: $color-text-label;
      }

      button {
        border: none;
        background: transparent;
        padding: 4px 0;
        color: $color-primary-dark;
        font-size: 13px;
        font-weight: 700;
        text-decoration: underline;
        cursor: pointer;
      }
    `,
  ],
})
export class TiendanubeErrorNoticeComponent {
  @Output() retry = new EventEmitter<void>();
}
