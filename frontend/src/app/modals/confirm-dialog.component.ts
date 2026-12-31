import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DbButtonComponent } from '@general-components';
import { ConfirmLeadComponent, ConfirmTone } from './confirm-lead/confirm-lead.component';
import { FormDialogShellComponent } from './form-dialog-shell/form-dialog-shell.component';

export interface ConfirmDialogData {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: 'primary' | 'secondary' | 'delete';
  /**
   * Ícono y color de la confirmación. Si no se indica, `delete` es «danger»
   * (ícono y botón rojos) y el resto «info».
   */
  tone?: ConfirmTone;
  /** Detalle opcional bajo el mensaje: una fila por ítem (nombre y valor). */
  lines?: { label: string; value: string }[];
  /** Valores largos: cada fila pone el valor debajo del nombre. */
  stackedLines?: boolean;
  /** Avisos sueltos debajo del detalle. */
  notes?: string[];
  /** Una opción para elegir; sin elegir no se puede confirmar. */
  choice?: {
    label: string;
    options: { value: string; label: string; hint?: string }[];
    selected: string | null;
    onSelect: (value: string) => void;
  };
  /** Un solo botón, para avisos que antes salían por alert(). */
  alertOnly?: boolean;
}

@Component({
  standalone: true,
  imports: [FormDialogShellComponent, ConfirmLeadComponent, DbButtonComponent],
  template: `
    <app-form-dialog-shell
      [title]="data.title"
      size="sm"
      [confirm]="true"
      (close)="cancel()"
    >
      <app-confirm-lead [tone]="tone" [title]="data.title">
        <p>{{ data.message }}</p>
        @if (data.lines?.length) {
          <ul
            class="confirm-lines"
            [class.confirm-lines--stacked]="data.stackedLines"
          >
            @for (line of data.lines; track $index) {
              <li>
                <span class="confirm-lines__label">{{ line.label }}</span>
                <span class="confirm-lines__value">{{ line.value }}</span>
              </li>
            }
          </ul>
        }
        @for (note of data.notes; track $index) {
          <p class="confirm-note">{{ note }}</p>
        }
        @if (data.choice; as choice) {
          <fieldset class="confirm-choice">
            <legend>{{ choice.label }}</legend>
            @for (option of choice.options; track option.value) {
              <label class="checkbox-field">
                <input
                  type="radio"
                  name="confirm-choice"
                  [value]="option.value"
                  [checked]="selected() === option.value"
                  (change)="select(option.value)"
                />
                <span>
                  <strong>{{ option.label }}</strong>
                  @if (option.hint) {
                    <small>{{ option.hint }}</small>
                  }
                </span>
              </label>
            }
          </fieldset>
        }
      </app-confirm-lead>
      @if (!data.alertOnly) {
        <db-button
          modalFooter
          [label]="data.cancelLabel ?? 'Cancelar'"
          variant="secondary"
          format="soft"
          (clicked)="cancel()"
        />
      }
      <db-button
        modalFooter
        [label]="data.confirmLabel ?? 'Confirmar'"
        [variant]="tone === 'danger' ? 'delete' : (data.confirmVariant ?? 'primary')"
        format="solid"
        [disabled]="!!data.choice && !selected()"
        [extraClass]="tone === 'danger' ? 'db-button--danger-solid' : ''"
        (clicked)="confirm()"
      />
    </app-form-dialog-shell>
  `,
  styles: [
    `
      .confirm-lines {
        list-style: none;
        margin: 12px 0 0;
        padding: 0;
        max-height: 40vh;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-size: 13px;
      }
      .confirm-lines li {
        display: flex;
        justify-content: space-between;
        gap: 12px;
      }
      .confirm-lines__label {
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .confirm-lines__value {
        flex: none;
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        text-align: right;
      }
      .confirm-lines--stacked li {
        flex-direction: column;
        gap: 2px;
      }
      .confirm-lines--stacked .confirm-lines__value {
        overflow-wrap: anywhere;
        text-align: left;
      }
      .confirm-choice {
        display: grid;
        gap: 10px;
        margin: 14px 0 0;
        padding: 0;
        border: 0;
        font-size: 13px;
      }
      .confirm-choice legend {
        margin-bottom: 8px;
        padding: 0;
      }
      .confirm-choice label {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        cursor: pointer;
      }
      .confirm-choice input {
        flex: none;
        margin: 2px 0 0;
      }
      .confirm-choice strong,
      .confirm-choice small {
        display: block;
      }
      .confirm-choice small {
        margin-top: 2px;
        font-size: 12px;
      }
      .confirm-note {
        margin: 10px 0 0;
        font-size: 13px;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogComponent {
  readonly data = inject<ConfirmDialogData>(DIALOG_DATA);
  private readonly dialogRef = inject(DialogRef<boolean>);
  readonly selected = signal(this.data.choice?.selected ?? null);

  get tone(): ConfirmTone {
    return this.data.tone ?? (this.data.confirmVariant === 'delete' ? 'danger' : 'info');
  }

  select(value: string): void {
    this.selected.set(value);
    this.data.choice?.onSelect(value);
  }

  confirm(): void {
    if (this.data.choice && !this.selected()) return;
    this.dialogRef.close(true);
  }

  cancel(): void {
    this.dialogRef.close(false);
  }
}
