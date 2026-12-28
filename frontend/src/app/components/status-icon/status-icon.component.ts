import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

const UNDO = 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11';
const CANCEL = 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM15 9l-6 6M9 9l6 6';

/** Trazo de cada paso de estado, por id de `orderStatusOptions` / `quoteStatusOptions`. */
export const STATUS_ICON_PATHS: Record<string, string> = {
  empezar: 'M7 4v16l13-8Z',
  terminar: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8.5 12.5l2.5 2.5 5-5.5',
  entregar:
    'M14 17V6H2v11h2.5M14 9h4l4 4.5V17h-2.5M9.5 17h5M9.5 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM19.5 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  cancelar: CANCEL,
  reabrir: UNDO,
  enviado: 'M22 2 11 13M22 2l-7 20-4-9-9-4Z',
  aceptado: 'm4 12.5 5.5 5.5L20 6.5',
  rechazado:
    'M17 14V2M9 18.1 10 14H4.2a2 2 0 0 1-1.9-2.6l2.3-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.8a2 2 0 0 0-1.8 1.1L12 22a3.1 3.1 0 0 1-3-3.9Z',
  cancelado: CANCEL,
  borrador: UNDO,
  'ver-pedido': 'M5 12h14M13 6l6 6-6 6',
};

/** Ícono decorativo de un paso de estado: siempre va junto a su texto. */
@Component({
  selector: 'app-status-icon',
  standalone: true,
  template: `
    @if (path(); as d) {
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path [attr.d]="d" />
      </svg>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusIconComponent {
  readonly action = input.required<string>();
  protected readonly path = computed(
    () => STATUS_ICON_PATHS[this.action()] ?? '',
  );
}
