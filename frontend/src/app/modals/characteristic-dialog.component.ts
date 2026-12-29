import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  DbButtonComponent,
  DbCheckboxComponent,
  DbFormErrorComponent,
  DbInputComponent,
} from '@general-components';
import { Characteristic } from '../core/models';
import { CharacteristicsService } from '../core/services/characteristics.service';
import { extractApiErrorMessage } from '../shared/utils/api-error';
import { normalizeSearchText } from '../shared/utils/search-text.util';
import { FormDialogShellComponent } from './form-dialog-shell/form-dialog-shell.component';

export interface CharacteristicDialogData {
  /** «+ Otra opción»: abre directo para sumar opciones a esa característica. */
  optionFor?: string;
  /** Se abre desde un producto: la característica nueva queda para productos. */
  forProduct?: boolean;
  /** Abre directo en «Nueva característica». */
  createNew?: boolean;
  isAdded: (id: string) => boolean;
  add: (id: string) => void;
  remove: (id: string) => void;
  select: (id: string, optionIds: string[]) => void;
}

@Component({
  standalone: true,
  imports: [
    FormsModule,
    FormDialogShellComponent,
    DbButtonComponent,
    DbCheckboxComponent,
    DbFormErrorComponent,
    DbInputComponent,
  ],
  template: `
    <app-form-dialog-shell
      [title]="title"
      [subtitle]="
        creating || optionFor
          ? 'Queda guardada para usarla en otros'
          : 'Tocá las que lleva este insumo'
      "
      size="md"
      (close)="close()"
    >
      @if (creating || optionFor) {
        <form class="ch" (ngSubmit)="save()" autocomplete="off">
          @if (creating) {
            <db-input
              label="Nombre"
              placeholder="Ej.: Capacidad"
              [(ngModel)]="name"
              name="characteristicName"
            />
            <div class="ch__field" role="group" aria-label="Se usa en">
              <span class="ch__lbl">Se usa en</span>
              @if (data.forProduct) {
                <db-checkbox
                  label="Productos"
                  [checked]="true"
                  [disabled]="true"
                />
                <db-checkbox
                  label="Insumos"
                  [(ngModel)]="forSupplies"
                  name="characteristicSupplies"
                />
              } @else {
                <db-checkbox
                  label="Insumos"
                  [checked]="true"
                  [disabled]="true"
                />
                <db-checkbox
                  label="Productos"
                  [(ngModel)]="forProducts"
                  name="characteristicProducts"
                />
              }
            </div>
          }

          <div class="ch__field">
            <span class="ch__lbl">Opciones</span>
            <ul class="ch__opts">
              @for (option of optionFor?.options ?? []; track option.id) {
                <li class="ch__op">{{ option.label }}</li>
              }
              @for (label of added; track label) {
                <li>
                  <button
                    type="button"
                    class="ch__op ch__op--new"
                    [attr.aria-label]="'Quitar ' + label"
                    (click)="removeAdded(label)"
                  >
                    {{ label }} ×
                  </button>
                </li>
              }
            </ul>
          </div>

          <div class="ch__add" (keydown.enter)="onEnter($event)">
            <db-input
              label="Agregar opción"
              placeholder="Escribí una opción"
              [(ngModel)]="text"
              name="characteristicOption"
            />
            <db-button
              label="Agregar"
              variant="secondary"
              format="soft"
              buttonType="button"
              (clicked)="pushOption()"
            />
          </div>

          @if (error) {
            <db-form-error>{{ error }}</db-form-error>
          }

          <div class="ch__foot">
            <db-button
              [label]="optionFor || data.createNew ? 'Cancelar' : 'Volver'"
              variant="cancel"
              format="soft"
              buttonType="button"
              (clicked)="back()"
            />
            <db-button
              [label]="
                saving
                  ? 'Guardando...'
                  : optionFor
                    ? 'Guardar opción'
                    : 'Crear y agregar'
              "
              variant="primary"
              format="solid"
              buttonType="submit"
              [disabled]="saving"
            />
          </div>
        </form>
      } @else {
        <div class="ch">
          @if (error) {
            <db-form-error>{{ error }}</db-form-error>
          }
          <ul class="ch__list">
            @for (item of supplyItems; track item.id) {
              <li class="ch__item">
                <div>
                  <b>{{ item.name }}</b>
                  <span>{{ summary(item) }}</span>
                </div>
                <button
                  type="button"
                  class="ch__op"
                  [class.ch__op--on]="data.isAdded(item.id)"
                  [attr.aria-pressed]="data.isAdded(item.id)"
                  [attr.aria-label]="
                    (data.isAdded(item.id) ? 'Quitar ' : 'Agregar ') + item.name
                  "
                  (click)="toggle(item.id)"
                >
                  {{ data.isAdded(item.id) ? 'Agregada' : 'Agregar' }}
                </button>
              </li>
            }
          </ul>
          <button type="button" class="ch__op ch__op--dash" (click)="startNew()">
            + Crear una nueva
          </button>
          <div class="ch__foot">
            <db-button
              label="Listo"
              variant="primary"
              format="solid"
              (clicked)="close()"
            />
          </div>
        </div>
      }
    </app-form-dialog-shell>
  `,
  styleUrl: './characteristic-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CharacteristicDialogComponent implements OnInit {
  private readonly service = inject(CharacteristicsService);
  private readonly dialogRef = inject(DialogRef<void>);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  readonly data = inject<CharacteristicDialogData>(DIALOG_DATA);

  items: Characteristic[] = [];
  creating = false;
  name = '';
  forProducts = true;
  forSupplies = true;
  /** Opciones nuevas todavía sin guardar. */
  added: string[] = [];
  text = '';
  error = '';
  saving = false;

  get supplyItems(): Characteristic[] {
    return this.items.filter((item) => item.forSupplies);
  }

  get optionFor(): Characteristic | null {
    return this.items.find((item) => item.id === this.data.optionFor) ?? null;
  }

  get title(): string {
    if (this.optionFor) return `Agregar opción a ${this.optionFor.name}`;
    return this.creating ? 'Nueva característica' : 'Agregar característica';
  }

  ngOnInit(): void {
    if (this.data.createNew) this.startNew();
    this.service
      .watch()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => {
        this.items = items;
        this.cdr.markForCheck();
      });
    this.service.refresh().subscribe({
      error: (err) => this.fail(err, 'No se pudieron cargar'),
    });
  }

  summary(item: Characteristic): string {
    return item.options.map((option) => option.label).join(', ');
  }

  toggle(id: string): void {
    if (this.data.isAdded(id)) this.data.remove(id);
    else this.data.add(id);
  }

  startNew(): void {
    this.creating = true;
    this.name = '';
    this.forProducts = true;
    this.forSupplies = true;
    this.added = [];
    this.text = '';
    this.error = '';
  }

  back(): void {
    if (this.data.optionFor || this.data.createNew) {
      this.close();
      return;
    }
    this.creating = false;
    this.error = '';
  }

  onEnter(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    this.pushOption();
  }

  pushOption(): void {
    this.added = this.withPendingText();
    this.text = '';
    this.error = '';
  }

  removeAdded(label: string): void {
    this.added = this.added.filter((item) => item !== label);
  }

  save(): void {
    if (this.saving) return;
    const current = this.optionFor;
    const options = this.withPendingText();
    if (!current && !this.name.trim()) {
      this.error = 'Escribí el nombre de la característica.';
      return;
    }
    if (!options.length) {
      this.error = current
        ? 'Escribí una opción que no esté en la lista.'
        : 'Agregá al menos una opción.';
      return;
    }

    this.saving = true;
    this.error = '';
    const request = current
      ? this.service.update(current.id, {
          options: [
            ...current.options,
            ...options.map((label) => ({ label })),
          ],
        })
      : this.service.create({
          name: this.name.trim(),
          options: options.map((label) => ({ label })),
          forSupplies: this.data.forProduct ? this.forSupplies : true,
          forProducts: this.data.forProduct ? true : this.forProducts,
          chosenOnSale: true,
        });
    const known = new Set(current?.options.map((option) => option.id));

    request.subscribe({
      next: (saved) => {
        this.saving = false;
        // De lo recién creado queda elegida la primera opción; en un producto
        // se marcan todas las que se escribieron.
        this.data.select(
          saved.id,
          saved.options
            .filter((option) => !known.has(option.id))
            .map((option) => option.id)
            .slice(0, current || this.data.forProduct ? undefined : 1),
        );
        if (this.data.optionFor || this.data.createNew) {
          this.close();
          return;
        }
        this.creating = false;
        this.cdr.markForCheck();
      },
      error: (err) => this.fail(err, 'No se pudo guardar'),
    });
  }

  close(): void {
    this.dialogRef.close();
  }

  private withPendingText(): string[] {
    const value = this.text.trim();
    if (!value) return this.added;
    const key = normalizeSearchText(value);
    const exists = [
      ...(this.optionFor?.options.map((option) => option.label) ?? []),
      ...this.added,
    ].some((label) => normalizeSearchText(label) === key);
    return exists ? this.added : [...this.added, value];
  }

  private fail(err: unknown, fallback: string): void {
    this.saving = false;
    this.error = extractApiErrorMessage(
      err as { error?: { message?: string | string[] } },
      fallback,
    );
    this.cdr.markForCheck();
  }
}
