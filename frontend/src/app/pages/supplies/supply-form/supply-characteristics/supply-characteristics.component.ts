import { Component, EventEmitter, Input, Output } from '@angular/core';
import { DbButtonComponent } from '@general-components';
import { Characteristic } from '../../../../core/models';
import { CharacteristicSelection } from './supply-characteristics.util';

export interface CharacteristicOptionToggle {
  characteristicId: string;
  optionId: string;
}

/** Sección «Características» del formulario de insumo (§31). */
@Component({
  selector: 'app-supply-characteristics',
  standalone: true,
  imports: [DbButtonComponent],
  templateUrl: './supply-characteristics.component.html',
  styleUrl: './supply-characteristics.component.scss',
})
export class SupplyCharacteristicsComponent {
  @Input() catalog: Characteristic[] = [];
  @Input() selection: CharacteristicSelection[] = [];
  @Input() multiId: string | null = null;
  /** «Cargar varios» solo al crear. */
  @Input() allowMulti = false;

  @Output() add = new EventEmitter<void>();
  @Output() addOption = new EventEmitter<string>();
  @Output() remove = new EventEmitter<string>();
  @Output() toggle = new EventEmitter<CharacteristicOptionToggle>();
  @Output() multiToggle = new EventEmitter<string>();

  get rows() {
    return this.selection.flatMap((entry) => {
      const characteristic = this.catalog.find(
        (item) => item.id === entry.characteristicId,
      );
      return characteristic
        ? [{ characteristic, selected: entry.optionIds }]
        : [];
    });
  }
}
