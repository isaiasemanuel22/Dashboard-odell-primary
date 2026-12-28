import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Etiqueta de un producto traído de la tienda sin costo (§29.6). */
@Component({
  selector: 'app-cost-pending-tag',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: 'Falta completar costo',
  styles: [
    `
      :host {
        display: inline-flex;
        align-self: flex-start;
        padding: 2px 9px;
        border-radius: 999px;
        background: #fef3c7;
        color: #92400e;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.5;
      }
    `,
  ],
})
export class CostPendingTagComponent {}
