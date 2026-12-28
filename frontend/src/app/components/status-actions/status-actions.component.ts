import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { DbButtonComponent } from '../db-button/db-button.component';
import { StatusIconComponent } from '../status-icon/status-icon.component';
import type { StatusMenuOption } from '../status-menu/status-menu.component';

/** Pasos de estado como botones, para el panel desplegado de una fila. */
@Component({
  selector: 'app-status-actions',
  standalone: true,
  imports: [DbButtonComponent, StatusIconComponent],
  template: `
    @if (options().length) {
      <div class="status-actions" role="group" aria-label="Cambiar estado">
        <span class="status-actions__title">Cambiar estado</span>
        @for (option of options(); track option.id) {
          <db-button
            [variant]="
              option.danger
                ? 'delete'
                : option.primary
                  ? 'primary-outline'
                  : 'secondary'
            "
            format="soft"
            [disabled]="busy() || !!option.disabled"
            [attr.title]="option.hint ?? null"
            (clicked)="selected.emit(option.id)"
          >
            <span class="status-actions__label">
              <app-status-icon [action]="option.id" />{{ option.label }}
            </span>
          </db-button>
        }
      </div>
      @if (blockedReason(); as reason) {
        <p class="status-actions__reason">{{ reason }}</p>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .status-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.45rem;
    }
    .status-actions__title {
      margin-right: 0.25rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: #64748b;
    }
    .status-actions__label {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
    }
    .status-actions__reason {
      margin: 0.35rem 0 0;
      font-size: 0.75rem;
      color: #64748b;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusActionsComponent {
  readonly options = input.required<StatusMenuOption[]>();
  readonly busy = input(false);
  readonly selected = output<string>();

  /** Por qué hay botones apagados, a la vista y sin repetir motivos. */
  protected readonly blockedReason = computed(() => {
    const blocked = this.options().filter((o) => o.disabled && o.hint);
    const reasons = [...new Set(blocked.map((o) => o.hint))];
    return reasons
      .map(
        (hint) =>
          `${blocked
            .filter((o) => o.hint === hint)
            .map((o) => `«${o.label}»`)
            .join(' y ')}: ${hint}.`,
      )
      .join(' ');
  });
}
