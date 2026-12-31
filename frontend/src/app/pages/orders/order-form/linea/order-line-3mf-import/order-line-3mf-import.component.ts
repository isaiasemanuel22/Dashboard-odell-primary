import { formatDuration } from '../../../../../shared/utils/duration.util';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DbButtonComponent } from '../../../../../components/db-button/db-button.component';
import { FormDialogService } from '../../../../../modals/form-dialog.service';
import {
  BAMBU_3MF_NOT_SLICED_WARNING,
  BAMBU_3MF_READ_ERROR,
  Bambu3mfPlate,
} from '../../../../../shared/utils/bambu-3mf.parser';
import { parsePrintFile } from '../../../../../shared/utils/print-file.parser';
import {
  GCODE_READ_ONLY_HINT,
  isGcodeFileName,
} from '../../../../../shared/utils/gcode-file.util';
import { SettingsFacade } from '../../../../../store/settings/settings.facade';
import { OrderLine3mfData, platesToOrderLineData } from './order-line-3mf.util';

/** Guarda el archivo en «Adjuntos» del documento; devuelve el aviso si no pudo. */
export type Attach3mfFn = (file: File) => Promise<string | null>;

/** Carga un .3mf en una línea 3D a medida de pedido o presupuesto (§30.1). */
@Component({
  selector: 'app-order-line-3mf-import',
  standalone: true,
  imports: [DbButtonComponent],
  templateUrl: './order-line-3mf-import.component.html',
  styleUrl:
    '../../../../products/product-form/sections/product-form-3mf-import/product-form-3mf-import.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderLine3mfImportComponent {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly dialogs = inject(FormDialogService);
  private readonly settingsFacade = inject(SettingsFacade);

  /** La línea ya tiene gramos u horas: se confirma antes de pisarlos. */
  @Input() hasData = false;
  @Input() attachFile: Attach3mfFn | null = null;
  @Output() readonly applied = new EventEmitter<OrderLine3mfData>();

  fileName = '';
  summary = '';
  note = '';
  error = '';
  attachWarning = '';
  reading = false;
  dragOver = false;
  /** Placas laminadas del archivo. */
  plates: Bambu3mfPlate[] = [];
  /** Lo que el archivo no trae o hay que revisar. */
  readWarning = '';
  /** Número de placa, 'all' = todas sumadas, null = falta elegir. */
  selected: number | 'all' | null = null;

  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.loadFile(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) void this.loadFile(file);
  }

  /** El archivo cargado es G-code: no queda en Adjuntos. */
  get readOnlyHint(): string {
    return isGcodeFileName(this.fileName) ? GCODE_READ_ONLY_HINT : '';
  }

  async loadFile(file: File): Promise<void> {
    if (this.reading) return;
    this.reading = true;
    this.error = '';
    this.attachWarning = '';
    this.cdr.markForCheck();
    try {
      const result = await parsePrintFile(file);
      const sliced = result.plates.filter((plate) => plate.sliced);
      if (!sliced.length) throw new Error(BAMBU_3MF_NOT_SLICED_WARNING);
      if (this.hasData && !(await this.confirmReplace())) return;

      this.fileName = file.name;
      this.plates = sliced;
      this.readWarning = result.warnings.join(' ');
      this.selected = null;
      this.note = '';
      this.summary = `${sliced.length} placas · elegí cuál usar`;
      if (sliced.length === 1) this.select(sliced[0].plate);
      this.cdr.markForCheck();
      this.attachWarning = (await this.attachFile?.(file)) ?? '';
    } catch (err: unknown) {
      this.error =
        err instanceof Error && err.message ? err.message : BAMBU_3MF_READ_ERROR;
    } finally {
      this.reading = false;
      this.cdr.markForCheck();
    }
  }

  select(choice: number | 'all'): void {
    const chosen =
      choice === 'all'
        ? this.plates
        : this.plates.filter((plate) => plate.plate === choice);
    if (!chosen.length) return;
    this.selected = choice;
    const data = platesToOrderLineData(
      chosen,
      this.settingsFacade.peekGeneralSettings()?.colors ?? [],
    );
    const grams = data.filaments.reduce((sum, row) => sum + row.grams, 0);
    this.summary = `Leído: ${detail(grams, data.printTimeHours)}`;
    this.note =
      data.purgeGrams > 0
        ? `Completamos filamentos, colores y horas. Los gramos incluyen ${formatNumber(data.purgeGrams)} g de purga. Podés corregir cualquier valor.`
        : 'Completamos filamentos, colores, gramos y horas. Podés corregir cualquier valor.';
    this.applied.emit(data);
    this.cdr.markForCheck();
  }

  plateTitle(plate: Bambu3mfPlate): string {
    return plate.name
      ? `Placa ${plate.plate} · ${plate.name}`
      : `Placa ${plate.plate}`;
  }

  plateDetail(plates: readonly Bambu3mfPlate[]): string {
    const data = platesToOrderLineData(plates, []);
    return detail(
      data.filaments.reduce((sum, row) => sum + row.grams, 0),
      data.printTimeHours,
    );
  }

  private confirmReplace(): Promise<boolean | undefined> {
    return firstValueFrom(
      this.dialogs.openConfirm({
        title: 'Reemplazar datos de impresión',
        message:
          'Se van a reemplazar los filamentos y el tiempo cargados. ¿Seguimos?',
        confirmLabel: 'Reemplazar',
        cancelLabel: 'Cancelar',
      }),
    );
  }
}

function detail(grams: number, hours: number | null): string {
  const parts = [`${formatNumber(grams)} g`];
  if (hours != null) parts.push(formatDuration(hours));
  return parts.join(' · ');
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(
    value,
  );
}
