import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { parseArsAmount } from '../../shared/utils/currency-ars.util';

export type DbInlineNumberKind = 'percent' | 'money';

/**
 * Número editable que parece texto hasta que se toca. Mientras tiene foco
 * muestra lo que se escribe; confirma con Enter o al salir, Esc revierte.
 */
@Component({
  selector: 'db-inline-number',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './db-inline-number.component.html',
  styleUrl: './db-inline-number.component.scss',
})
export class DbInlineNumberComponent {
  readonly value = input<number | null>(null);
  readonly kind = input<DbInlineNumberKind>('money');
  readonly readonly = input(false);
  readonly ariaLabel = input('');
  readonly tone = input<'neg' | 'zero' | null>(null);

  readonly committed = output<number | null>();

  /** Texto tipeado; `null` si no se tocó o no tiene foco. */
  readonly typed = signal<string | null>(null);

  readonly formatted = computed(() =>
    this.format(this.value(), this.kind()),
  );
  readonly shown = computed(() => this.typed() ?? this.formatted());
  /** Ancho al contenido, para que el prefijo quede pegado al número. */
  readonly widthCh = computed(() => Math.max(3, this.shown().length + 1));

  private format(value: number | null, kind: DbInlineNumberKind): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return '';
    }
    return value.toLocaleString('es-AR', {
      maximumFractionDigits: kind === 'percent' ? 1 : 2,
    });
  }

  /** El mouseup del clic que da foco deselecciona: se ignora una vez. */
  private skipMouseup = false;

  onFocus(event: FocusEvent): void {
    // `typed` arranca recién con la primera tecla: si el valor cambia mientras
    // tiene foco (p. ej. al confirmar el campo anterior con Tab), se ve el nuevo.
    const el = event.target as HTMLInputElement;
    el.select();
    this.skipMouseup = true;
  }

  onMouseup(event: MouseEvent): void {
    if (this.skipMouseup) event.preventDefault();
    this.skipMouseup = false;
  }

  onInput(event: Event): void {
    this.typed.set((event.target as HTMLInputElement).value);
  }

  onKeydown(event: KeyboardEvent): void {
    const el = event.target as HTMLInputElement;
    // stopPropagation: el overlay del modal escucha keydown en el body y, si
    // le llega, pregunta «¿descartar cambios?».
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      el.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.typed.set(null);
      el.value = this.formatted();
      el.blur();
    }
  }

  onBlur(): void {
    const text = this.typed();
    if (text === null) return; // sin cambios o salió con Esc
    this.typed.set(null);
    // Sin cambios respecto de lo mostrado (el valor puede tener más decimales).
    if (text.trim() === this.formatted()) return;
    const next = text.trim() === '' ? null : parseArsAmount(text);
    const prev = this.value() ?? null;
    if (next === prev) return;
    this.committed.emit(next);
  }
}
