import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { MAX_EXTRA_SIZE, MIN_EXTRA_SIZE } from './photo-products.util';

/** Lo que la fila muestra de un producto sumado. */
export interface PartView {
  readonly id: string;
  readonly name: string;
  readonly thumb: string;
  readonly size: number;
  readonly keepBg: boolean;
  readonly status: 'working' | 'done' | 'error';
  readonly progress: string;
  readonly error: string;
  readonly retry: boolean;
  readonly canForward: boolean;
  readonly canBack: boolean;
}

/** Fila de un producto sumado en «Lo que se aplicó». */
@Component({
  selector: 'db-part-row',
  standalone: true,
  templateUrl: './part-row.component.html',
  styleUrl: './part-row.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartRowComponent {
  @Input({ required: true }) part!: PartView;
  @Output() choose = new EventEmitter<void>();
  @Output() resize = new EventEmitter<number>();
  /** Se soltó el control: lo próximo es otro paso de deshacer. */
  @Output() released = new EventEmitter<void>();
  @Output() move = new EventEmitter<1 | -1>();
  @Output() fix = new EventEmitter<void>();
  @Output() retry = new EventEmitter<void>();
  @Output() keepBackground = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();

  readonly minSize = MIN_EXTRA_SIZE * 100;
  readonly maxSize = MAX_EXTRA_SIZE * 100;
}
