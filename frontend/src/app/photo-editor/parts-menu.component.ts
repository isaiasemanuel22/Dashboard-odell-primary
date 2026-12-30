import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

/** Otra foto que se puede sumar: una abierta o una del mismo producto. */
export interface PartChoice {
  readonly key: string;
  readonly name: string;
  readonly thumb: string;
  /** Foto del producto que hay que abrir; las abiertas ya están. */
  readonly source?: string | File;
}

/** Desplegable de «Sumar otro producto». */
@Component({
  selector: 'db-parts-menu',
  standalone: true,
  templateUrl: './parts-menu.component.html',
  styleUrl: './parts-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartsMenuComponent {
  @Input() choices: readonly PartChoice[] = [];
  @Input() listTitle = '';
  @Output() upload = new EventEmitter<void>();
  @Output() pick = new EventEmitter<PartChoice>();
}
