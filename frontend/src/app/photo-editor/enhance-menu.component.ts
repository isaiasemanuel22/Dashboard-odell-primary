import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { EnhanceSettings, NO_ENHANCE } from './photo-settings';

export type EnhanceControl = 'brightness' | 'contrast' | 'color';

export interface EnhanceChange {
  readonly control: EnhanceControl;
  readonly value: number;
}

/** Desplegable de «Mejorar»: el automático y los tres controles a mano. */
@Component({
  selector: 'db-enhance-menu',
  standalone: true,
  templateUrl: './enhance-menu.component.html',
  styleUrl: './enhance-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnhanceMenuComponent {
  @Input() value: EnhanceSettings | null = null;
  @Output() toggleAuto = new EventEmitter<void>();
  @Output() adjust = new EventEmitter<EnhanceChange>();
  /** Se soltó el control: el próximo movimiento es otro paso de deshacer. */
  @Output() released = new EventEmitter<void>();
  @Output() reset = new EventEmitter<void>();

  readonly controls: { control: EnhanceControl; label: string }[] = [
    { control: 'brightness', label: 'Brillo' },
    { control: 'contrast', label: 'Contraste' },
    { control: 'color', label: 'Color' },
  ];

  get current(): EnhanceSettings {
    return this.value ?? NO_ENHANCE;
  }

  get untouched(): boolean {
    const { brightness, contrast, color } = this.current;
    return !brightness && !contrast && !color;
  }

  set(control: EnhanceControl, value: string | number): void {
    this.adjust.emit({ control, value: Number(value) });
  }
}
