import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { MAX_TEXT_SIZE, MIN_TEXT_SIZE, TextAlign, TextItem, TextStyle } from './photo-settings';

export interface TextEdit {
  readonly patch: Partial<TextItem>;
  /** Cambios seguidos con el mismo grupo son un solo paso de deshacer. */
  readonly group?: string;
}

export const TEXT_COLORS = [
  { value: '#000000', name: 'Negro' },
  { value: '#ffffff', name: 'Blanco' },
  { value: '#0f172a', name: 'Azul noche' },
  { value: '#0d7aaa', name: 'Azul Odell' },
  { value: '#00aae4', name: 'Celeste Odell' },
  { value: '#d9f1fb', name: 'Celeste claro' },
] as const;

/** Fila de un texto en «Lo que se aplicó». */
@Component({
  selector: 'db-text-row',
  standalone: true,
  templateUrl: './text-row.component.html',
  styleUrl: './text-row.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextRowComponent {
  @Input({ required: true }) item!: TextItem;
  @Input() index = 0;
  /** Solo el elegido muestra cómo se ve. */
  @Input() selected = false;
  @Output() edit = new EventEmitter<TextEdit>();
  /** Se soltó el control: lo próximo es otro paso de deshacer. */
  @Output() released = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();
  @Output() choose = new EventEmitter<void>();

  readonly colors = TEXT_COLORS;
  readonly minSize = MIN_TEXT_SIZE * 1000;
  readonly maxSize = MAX_TEXT_SIZE * 1000;
  readonly styles: { value: TextStyle; label: string }[] = [
    { value: 'simple', label: 'Simple' },
    { value: 'card', label: 'Con fondo' },
  ];
  readonly aligns: { value: TextAlign; label: string; path: string }[] = [
    { value: 'left', label: 'Alinear a la izquierda', path: 'M4 6h16M4 12h10M4 18h13' },
    { value: 'center', label: 'Centrar el texto', path: 'M4 6h16M7 12h10M5.5 18h13' },
    { value: 'right', label: 'Alinear a la derecha', path: 'M4 6h16M10 12h10M7 18h13' },
  ];
}
