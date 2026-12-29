import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import { ColorConfig, LineCharacteristic } from '../../core/models';
import {
  COLOR_CHARACTERISTIC_ID,
  SaleCharacteristic,
} from '../../shared/utils/product-variants.util';

/** Una opción por característica, para vender un producto (§31). */
@Component({
  selector: 'app-variant-picker',
  standalone: true,
  templateUrl: './variant-picker.component.html',
  styleUrl: './variant-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VariantPickerComponent {
  @Input() characteristics: SaleCharacteristic[] = [];
  @Input() selection: readonly LineCharacteristic[] = [];
  @Input() colors: readonly ColorConfig[] = [];
  @Output() readonly selectionChange = new EventEmitter<LineCharacteristic[]>();

  isOn(characteristicId: string, optionId: string): boolean {
    return this.selection.some(
      (ref) =>
        ref.characteristicId === characteristicId && ref.optionId === optionId,
    );
  }

  hex(characteristicId: string, optionId: string): string | null {
    if (characteristicId !== COLOR_CHARACTERISTIC_ID) return null;
    return this.colors.find((color) => color.id === optionId)?.hex ?? null;
  }

  choose(
    characteristic: SaleCharacteristic,
    option: { id: string; label: string },
  ): void {
    if (this.isOn(characteristic.id, option.id)) return;
    const chosen = {
      characteristicId: characteristic.id,
      optionId: option.id,
      name: characteristic.name,
      label: option.label,
    };
    // En el orden de la lista (el de Ajustes, con Color al final).
    this.selectionChange.emit(
      this.characteristics.flatMap((item) => {
        const ref =
          item.id === chosen.characteristicId
            ? chosen
            : this.selection.find((entry) => entry.characteristicId === item.id);
        return ref ? [ref] : [];
      }),
    );
  }
}
