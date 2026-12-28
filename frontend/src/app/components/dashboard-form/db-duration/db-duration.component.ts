import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  forwardRef,
  inject,
  Input,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { hoursToParts, partsToHours } from '../../../shared/utils/duration.util';
import { DbFormFieldComponent } from '../db-form-field/db-form-field.component';

let dbDurationId = 0;

type PartKey = 'hours' | 'minutes' | 'seconds';

/**
 * Tiempo en tres cajas: horas : minutos : segundos. El valor es en horas
 * decimales (como se guarda), o null si las tres quedan vacías.
 */
@Component({
  selector: 'db-duration',
  standalone: true,
  imports: [DbFormFieldComponent],
  templateUrl: './db-duration.component.html',
  styleUrl: './db-duration.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DbDurationComponent),
      multi: true,
    },
  ],
})
export class DbDurationComponent implements ControlValueAccessor {
  @Input() label = '';
  @Input() hint = '';
  @Input() error = '';
  @Input() required = false;
  @Input() name = '';
  @Input() readonly = false;
  @Input() disabled = false;

  private readonly cdr = inject(ChangeDetectorRef);
  readonly inputId = `db-duration-${++dbDurationId}`;

  readonly boxes: { key: PartKey; unit: string; aria: string; suffix: string }[] = [
    { key: 'hours', unit: 'h', aria: 'horas', suffix: '' },
    { key: 'minutes', unit: 'min', aria: 'minutos', suffix: '-min' },
    { key: 'seconds', unit: 's', aria: 'segundos', suffix: '-seg' },
  ];

  text: Record<PartKey, string> = { hours: '', minutes: '', seconds: '' };
  private modelValue: number | null = null;
  private focused = false;
  private onChange: (value: number | null) => void = () => {};
  private onTouched: () => void = () => {};

  get describedBy(): string | null {
    const ids: string[] = [];
    if (this.error) ids.push(`${this.inputId}-err`);
    if (this.hint) ids.push(`${this.inputId}-hint`);
    return ids.join(' ') || null;
  }

  writeValue(value: number | string | null): void {
    const empty = value === null || value === undefined || value === '';
    this.modelValue = empty ? null : Math.max(0, Number(value) || 0);
    // Mientras se escribe, las cajas muestran lo tipeado.
    if (!this.focused) this.showModel();
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.cdr.markForCheck();
  }

  onFocus(input: HTMLInputElement): void {
    this.focused = true;
    input.select();
  }

  onInput(key: PartKey, input: HTMLInputElement): void {
    const clean = input.value.replace(/[^\d.,]/g, '');
    if (clean !== input.value) input.value = clean;
    this.text[key] = clean;
    const { hours, minutes, seconds } = this.text;
    this.modelValue =
      hours || minutes || seconds
        ? partsToHours({
            hours: toNumber(hours),
            minutes: toNumber(minutes),
            seconds: toNumber(seconds),
          })
        : null;
    this.onChange(this.modelValue);
  }

  /** «:» pasa a la caja siguiente, como al escribir 1:30:00. */
  onKeydown(event: KeyboardEvent, input: HTMLInputElement): void {
    if (event.key !== ':') return;
    event.preventDefault();
    const inputs = Array.from(
      input.closest('.db-duration')?.querySelectorAll('input') ?? [],
    );
    inputs[inputs.indexOf(input) + 1]?.focus();
  }

  /**
   * Al salir de las tres cajas, 90 minutos pasan a 1:30:00. Entre caja y caja
   * no se toca nada: si no, vaciarlas de a una volvería a escribir ceros.
   */
  onFocusOut(event: FocusEvent): void {
    const group = event.currentTarget as HTMLElement;
    if (group.contains(event.relatedTarget as Node | null)) return;
    this.focused = false;
    this.showModel();
    this.onTouched();
  }

  private showModel(): void {
    if (this.modelValue === null) {
      this.text = { hours: '', minutes: '', seconds: '' };
    } else {
      const parts = hoursToParts(this.modelValue);
      this.text = {
        hours: String(parts.hours),
        minutes: String(parts.minutes).padStart(2, '0'),
        seconds: String(parts.seconds).padStart(2, '0'),
      };
    }
    this.cdr.markForCheck();
  }
}

/** Acepta «1,5» o «1.5»: quien carga horas con decimales no pierde la coma. */
function toNumber(text: string): number {
  return Number(text.replace(',', '.')) || 0;
}
