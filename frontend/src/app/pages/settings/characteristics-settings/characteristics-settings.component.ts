import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  DB_DATA_TABLE,
  DbButtonComponent,
  DbStateMessageComponent,
  MobileSettingsPageComponent,
  MobileSheetComponent,
  type OdlActionEvent,
  type OdlColumn,
  type OdlRowAction,
} from '@general-components';
import { Characteristic } from '../../../core/models';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { CharacteristicsService } from '../../../core/services/characteristics.service';
import { RealtimeService } from '../../../core/services/realtime.service';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { extractApiErrorMessage } from '../../../shared/utils/api-error';
import { SuppliesFacade } from '../../../store/supplies/supplies.facade';
import { SettingsEditBaseline } from '../settings-unsaved-changes';
import { CharacteristicEditorComponent } from './characteristic-editor.component';
import {
  CharacteristicDraft,
  draftError,
  draftPayload,
  newDraft,
  pushPendingOption,
} from './characteristic-draft.util';

/** «Color» no es una característica: usa su propia lista (§31). */
const COLOR_ROW_ID = 'color';

interface CharacteristicRow {
  id: string;
  name: string;
  item: Characteristic | null;
}

@Component({
  selector: 'app-characteristics-settings',
  standalone: true,
  imports: [
    RouterLink,
    ...DB_DATA_TABLE,
    DbButtonComponent,
    DbStateMessageComponent,
    MobileSettingsPageComponent,
    MobileSheetComponent,
    CharacteristicEditorComponent,
  ],
  templateUrl: './characteristics-settings.component.html',
  styleUrl: './characteristics-settings.component.scss',
})
export class CharacteristicsSettingsComponent implements OnInit {
  private readonly service = inject(CharacteristicsService);
  private readonly realtime = inject(RealtimeService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly suppliesFacade = inject(SuppliesFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly baseline = new SettingsEditBaseline();

  readonly isMobile = inject(BreakpointService).isMobile;

  items: Characteristic[] = [];
  rows: CharacteristicRow[] = [];
  loading = true;
  message = '';
  error = '';
  saving = false;
  draft: CharacteristicDraft | null = null;

  readonly columns: OdlColumn<CharacteristicRow>[] = [
    {
      key: 'name',
      header: 'Nombre',
      type: 'primary',
      note: (row) =>
        row.item && this.isInUse(row.item)
          ? { text: this.inUseText(row.item), tone: 'muted' }
          : null,
    },
    { key: 'options', header: 'Opciones' },
    {
      key: 'usedIn',
      header: 'Se usa en',
      value: (row) => (row.item ? this.usedIn(row.item) : 'Insumos y productos'),
    },
    {
      key: 'sale',
      header: 'Al vender',
      value: (row) => this.saleLabel(row.item),
    },
  ];

  readonly actions: OdlRowAction<CharacteristicRow>[] = [
    { id: 'editar', label: 'Editar', hidden: (row) => !row.item },
    {
      id: 'eliminar',
      label: 'Eliminar',
      danger: true,
      hidden: (row) => !row.item || this.isInUse(row.item),
    },
    {
      id: 'eliminar-en-uso',
      label: 'Eliminar (en uso)',
      danger: true,
      disabled: () => true,
      hidden: (row) => !row.item || !this.isInUse(row.item),
    },
  ];

  readonly actionsAriaLabel = (row: CharacteristicRow): string =>
    `Acciones de ${row.name}`;

  ngOnInit(): void {
    this.service
      .watch()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => {
        this.items = items;
        this.rows = [
          ...items.map((item) => ({ id: item.id, name: item.name, item })),
          { id: COLOR_ROW_ID, name: 'Color', item: null },
        ];
        this.loading = false;
      });
    this.load();
    this.realtime.bindSmartReload(
      this.destroyRef,
      ['settings', 'supplies', 'products'],
      () => this.service.refreshIfLoaded(),
    );
  }

  get editing(): Characteristic | null {
    return this.items.find((item) => item.id === this.draft?.id) ?? null;
  }

  get editorTitle(): string {
    return this.editing
      ? `Editar «${this.editing.name}»`
      : 'Nueva característica';
  }

  hasUnsavedChanges(): boolean {
    return !!this.draft && this.baseline.isDirty(this.draft);
  }

  usedIn(item: Characteristic): string {
    if (item.forSupplies && item.forProducts) return 'Insumos y productos';
    if (item.forSupplies) return 'Insumos';
    return item.forProducts ? 'Productos' : '—';
  }

  saleLabel(item: Characteristic | null): string {
    return !item || item.chosenOnSale ? 'Se elige' : 'Solo informa';
  }

  isInUse(item: Characteristic): boolean {
    return item.suppliesCount > 0 || item.productsCount > 0;
  }

  inUseText(item: Characteristic): string {
    const count = (total: number, noun: string) =>
      total > 0 ? [`${total} ${noun}${total === 1 ? '' : 's'}`] : [];
    const users = [
      ...count(item.suppliesCount, 'insumo'),
      ...count(item.productsCount, 'producto'),
    ].join(' y ');
    return `En uso por ${users}: no se puede eliminar`;
  }

  openEditor(item?: Characteristic): void {
    this.draft = newDraft(item);
    this.baseline.capture(this.draft);
    this.error = '';
    this.message = '';
  }

  closeEditor(): void {
    this.draft = null;
    this.error = '';
  }

  onAction(event: OdlActionEvent<CharacteristicRow>): void {
    const item = event.row.item;
    if (!item) return;
    if (event.actionId === 'editar') this.openEditor(item);
    if (event.actionId === 'eliminar') this.remove(item);
  }

  save(): void {
    const draft = this.draft;
    if (!draft || this.saving) return;
    this.error = draftError(draft);
    if (this.error) return;
    pushPendingOption(draft);

    this.saving = true;
    const payload = draftPayload(draft);
    const request = draft.id
      ? this.service.update(draft.id, payload)
      : this.service.create(payload);
    request.subscribe({
      next: () => {
        this.saving = false;
        this.message = 'Característica guardada.';
        // Un cambio de nombre se ve en los insumos que la usan.
        if (draft.id) this.suppliesFacade.refresh();
        this.closeEditor();
      },
      error: (err) => {
        this.saving = false;
        this.error = extractApiErrorMessage(err, 'No se pudo guardar');
      },
    });
  }

  remove(item: Characteristic): void {
    if (this.isInUse(item)) return;
    this.formDialogs
      .openConfirm({
        title: 'Eliminar característica',
        message: `¿Eliminar «${item.name}» y sus opciones?`,
        confirmLabel: 'Eliminar',
        confirmVariant: 'delete',
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.service.delete(item.id).subscribe({
          next: () => {
            this.message = 'Característica eliminada.';
            if (this.draft?.id === item.id) this.closeEditor();
          },
          error: (err) => {
            this.message = extractApiErrorMessage(err, 'No se pudo eliminar');
          },
        });
      });
  }

  private load(): void {
    this.service.refresh().subscribe({
      error: (err) => {
        this.loading = false;
        this.message = extractApiErrorMessage(
          err,
          'No se pudieron cargar las características',
        );
      },
    });
  }
}
