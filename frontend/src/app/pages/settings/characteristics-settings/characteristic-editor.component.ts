import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DbCheckboxComponent, DbInputComponent } from '@general-components';
import {
  CharacteristicDraft,
  moveOption,
  pushPendingOption,
} from './characteristic-draft.util';

/** Campos de alta y edición; el mismo en el panel y en la hoja mobile. */
@Component({
  selector: 'app-characteristic-editor',
  standalone: true,
  imports: [FormsModule, DbCheckboxComponent, DbInputComponent],
  templateUrl: './characteristic-editor.component.html',
  styleUrl: './characteristic-editor.component.scss',
})
export class CharacteristicEditorComponent {
  @Input({ required: true }) draft!: CharacteristicDraft;
  /** Opciones que usa algún insumo o producto: se renombran y mueven, no se quitan. */
  @Input() usedOptionIds: string[] = [];

  readonly move = moveOption;

  isUsed(id: string | undefined): boolean {
    return !!id && this.usedOptionIds.includes(id);
  }

  add(): void {
    pushPendingOption(this.draft);
  }

  onEnter(event: Event): void {
    event.preventDefault();
    this.add();
  }

  remove(key: string): void {
    this.draft.options = this.draft.options.filter((item) => item.key !== key);
  }
}
