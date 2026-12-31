import { formatDuration } from '../../../../../shared/utils/duration.util';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../../../environments/environment';
import {
  ColorConfig,
  FdmFilamentLine,
  Product,
  ProductAttachment,
} from '../../../../../core/models';
import { FormDialogService } from '../../../../../modals/form-dialog.service';
import { SettingsFacade } from '../../../../../store/settings/settings.facade';
import {
  hasValidFdmFilamentInput,
  normalizePurgeGrams,
  totalFdmFilamentGrams,
} from '../../../../../shared/utils/fdm.helpers';
import {
  BAMBU_3MF_READ_ERROR,
  Bambu3mfParseResult,
  Bambu3mfPlate,
  Bambu3mfPlatesResult,
  plateToParseResult,
} from '../../../../../shared/utils/bambu-3mf.parser';
import { parsePrintFile } from '../../../../../shared/utils/print-file.parser';
import { extractApiErrorMessage } from '../../../../../shared/utils/api-error';
import {
  bambuFilamentsToFdmLines,
  keepsLoadedGrams,
} from '../../product-form-3mf-apply';
import {
  Plate3mfGenerateResult,
  Product3mfPlatesService,
  plate3mfBaseName,
} from '../../services/product-3mf-plates.service';
import { DbButtonComponent } from '../../../../../components/db-button/db-button.component';

export interface ProductForm3mfApplyPayload {
  file: File;
  result: Bambu3mfParseResult;
  filaments: FdmFilamentLine[];
  printTimeHours: number | null;
  purgeGrams: number | null;
  colorChanges: number | null;
  /** El archivo vino de «Volver a leer»: ya está guardado en el producto. */
  alreadyStored: boolean;
}

export const KEPT_DATA_NOTICE =
  'El archivo no está laminado: dejamos los gramos y las horas que ya tenías.';

export const REREAD_ERROR =
  'No se pudo leer el archivo guardado. Probá de nuevo o elegilo con «Cambiar archivo».';

/** Piezas creadas con «Generar todas las placas», listas para armar el combo. */
export interface ProductForm3mfPiecesPayload {
  pieces: Product[];
  baseName: string;
  categoryIds: string[];
}

@Component({
  selector: 'app-product-form-3mf-import',
  standalone: true,
  imports: [DbButtonComponent],
  templateUrl: './product-form-3mf-import.component.html',
  styleUrl: './product-form-3mf-import.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductForm3mfImportComponent implements OnChanges {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly http = inject(HttpClient);
  private readonly dialogs = inject(FormDialogService);
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly platesService = inject(Product3mfPlatesService);

  @Input() existingFilaments: FdmFilamentLine[] = [];
  @Input() existingPrintHours = 0;
  /** .3mf ya guardado en el producto (edición). */
  @Input() existingAttachment: ProductAttachment | null = null;
  /** Valores del producto para la línea «Guardado: …». */
  @Input() savedPrintHours = 0;
  @Input() savedGrams = 0;
  @Input() savedColorCount = 0;
  /** Nombre cargado en el formulario (base del nombre de cada pieza). */
  @Input() productName = '';
  /** Categorías del formulario: las piezas generadas las heredan. */
  @Input() categoryIds: string[] = [];
  /** Solo al crear un producto: editar uno existente no genera piezas. */
  @Input() allowGenerateAll = false;
  /** El archivo leído en esta sesión ya está en los adjuntos. */
  @Input() sessionAttached = false;
  @Input() uploading = false;
  @Input() uploadError = '';
  /** Se leyó un archivo (todavía puede faltar elegir la placa). */
  @Output() readonly fileRead = new EventEmitter<{ alreadyStored: boolean }>();
  @Output() readonly removeRequested = new EventEmitter<void>();
  @Output() readonly applied = new EventEmitter<ProductForm3mfApplyPayload>();
  @Output() readonly piecesGenerated =
    new EventEmitter<ProductForm3mfPiecesPayload>();

  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;

  fileName: string | null = null;
  /** Una sola línea: «Leído: …» o «Guardado: …». */
  cardSummary: string | null = null;
  fromBambu = false;
  noteKind: 'ok' | 'warn' | null = null;
  noteText = '';
  reading = false;
  dragOver = false;
  error = '';
  /** Placas del archivo cuando trae más de una (hay que elegir cuál usar). */
  platesResult: Bambu3mfPlatesResult | null = null;
  selectedPlate: number | null = null;
  generating = false;
  progressText = '';

  private currentFile: File | null = null;
  private currentStored = false;
  private seededFromAttachment = false;
  private sessionRead = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (
      changes['existingAttachment'] ||
      changes['savedPrintHours'] ||
      changes['savedGrams'] ||
      changes['savedColorCount']
    ) {
      this.syncExistingAttachmentCard();
    }
  }

  get hasCard(): boolean {
    return !!this.fileName;
  }

  /** Solo con un adjunto ya guardado y antes de leer otro archivo. */
  get showRereadButton(): boolean {
    return !!this.existingAttachment?.url && !this.sessionRead;
  }

  /** «Quitar» solo si lo que muestra la tarjeta está adjunto. */
  get showRemoveButton(): boolean {
    return this.sessionRead ? this.sessionAttached : !!this.existingAttachment;
  }

  /** Se quitó el adjunto que mostraba: vuelve a lo que quede guardado. */
  reset(): void {
    this.sessionRead = false;
    this.seededFromAttachment = false;
    this.currentFile = null;
    this.platesResult = null;
    this.selectedPlate = null;
    this.fileName = null;
    this.cardSummary = null;
    this.fromBambu = false;
    this.noteKind = null;
    this.noteText = '';
    this.error = '';
    this.cdr.markForCheck();
  }

  onBrowse(): void {
    this.fileInput?.nativeElement.click();
  }

  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (file) void this.handleFile(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = true;
    this.cdr.markForCheck();
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = false;
    this.cdr.markForCheck();
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = false;
    const file = event.dataTransfer?.files?.[0] ?? null;
    if (file) void this.handleFile(file);
    this.cdr.markForCheck();
  }

  onChangeFile(): void {
    this.onBrowse();
  }

  /** Baja por nuestra API el .3mf guardado (el depósito no responde con CORS). */
  async onReread(): Promise<void> {
    const attachment = this.existingAttachment;
    if (!attachment?.url || this.reading) return;

    this.reading = true;
    this.error = '';
    this.cdr.markForCheck();

    let file: File;
    try {
      const blob = await firstValueFrom(
        this.http.get(`${environment.apiUrl}/upload/model`, {
          params: new HttpParams().set('url', attachment.url),
          responseType: 'blob',
        }),
      );
      file = new File([blob], attachment.name || 'modelo.3mf', {
        type: 'model/3mf',
      });
    } catch {
      this.error = REREAD_ERROR;
      return;
    } finally {
      this.reading = false;
      this.cdr.markForCheck();
    }
    await this.handleFile(file, true);
  }

  private syncExistingAttachmentCard(): void {
    const attachment = this.existingAttachment;
    if (!attachment) {
      if (this.seededFromAttachment && !this.sessionRead) {
        this.fileName = null;
        this.cardSummary = null;
        this.fromBambu = false;
        this.seededFromAttachment = false;
      }
      this.cdr.markForCheck();
      return;
    }

    if (!this.sessionRead) {
      this.fileName = attachment.name;
      this.fromBambu = false;
      this.cardSummary = buildSavedSummary(
        this.savedPrintHours,
        this.savedGrams,
        this.savedColorCount,
      );
      this.seededFromAttachment = true;
    }

    this.cdr.markForCheck();
  }

  private async handleFile(
    file: File,
    alreadyStored = false,
  ): Promise<void> {
    if (!/\.(3mf|gcode)$/i.test(file.name)) {
      this.error = BAMBU_3MF_READ_ERROR;
      this.cdr.markForCheck();
      return;
    }

    this.reading = true;
    this.error = '';
    this.cdr.markForCheck();

    let plates: Bambu3mfPlatesResult;
    try {
      plates = await parsePrintFile(file);
    } catch (err: unknown) {
      this.showReadError(err);
      return;
    } finally {
      this.reading = false;
      this.cdr.markForCheck();
    }

    // Solo se pregunta si el archivo trae algo que pueda pisar lo cargado.
    const bringsData = plates.plates.some(
      (p) => (p.totalGrams ?? 0) > 0 || (p.printHours ?? 0) > 0,
    );
    const hasData =
      hasValidFdmFilamentInput(this.existingFilaments) ||
      Number(this.existingPrintHours) > 0;
    if (bringsData && hasData) {
      const ok = await firstValueFrom(
        this.dialogs.openConfirm({
          title: 'Reemplazar datos de impresión',
          message:
            'Se van a reemplazar los filamentos y el tiempo cargados. ¿Seguimos?',
          confirmLabel: 'Reemplazar',
          cancelLabel: 'Cancelar',
        }),
      );
      if (!ok) return;
    }

    try {
      this.sessionRead = true;
      this.currentFile = file;
      this.currentStored = alreadyStored;
      this.fileName = file.name;
      this.fromBambu = plates.slicer === 'bambu';
      this.fileRead.emit({ alreadyStored });

      if (plates.plates.length > 1) {
        // Varias placas: se elige cuál usar; recién ahí se aplica al producto.
        this.platesResult = plates;
        this.selectedPlate = null;
        this.cardSummary = `${plates.plates.length} placas · elegí cuál usar`;
        this.noteKind = null;
        this.noteText = '';
      } else {
        this.platesResult = null;
        this.selectedPlate = null;
        this.applyPlate(file, plates, plates.plates[0]!);
      }
    } catch (err: unknown) {
      this.showReadError(err);
    } finally {
      this.cdr.markForCheck();
    }
  }

  private showReadError(err: unknown): void {
    this.fileName = this.existingAttachment?.name ?? null;
    this.cardSummary = null;
    this.fromBambu = false;
    this.sessionRead = false;
    this.platesResult = null;
    this.selectedPlate = null;
    this.currentFile = null;
    this.noteKind = null;
    this.noteText = '';
    this.error =
      err instanceof Error && err.message
        ? err.message
        : BAMBU_3MF_READ_ERROR;
    this.syncExistingAttachmentCard();
  }

  /** Elegir una placa de la lista: se aplica al producto como un import común. */
  onSelectPlate(plate: Bambu3mfPlate): void {
    const plates = this.platesResult;
    const file = this.currentFile;
    if (!plates || !file || this.generating) return;
    this.selectedPlate = plate.plate;
    this.applyPlate(file, plates, plate);
    this.cdr.markForCheck();
  }

  get showGenerateAll(): boolean {
    return (
      this.allowGenerateAll &&
      !!this.platesResult &&
      this.platesResult.plates.length > 1 &&
      this.platesResult.plates.some((p) => p.sliced)
    );
  }

  plateTitle(plate: Bambu3mfPlate): string {
    return plate.name
      ? `Placa ${plate.plate} · ${plate.name}`
      : `Placa ${plate.plate}`;
  }

  plateDetail(plate: Bambu3mfPlate): string {
    const parts: string[] = [];
    if (plate.totalGrams != null)
      parts.push(`${formatNumber(plate.totalGrams)} g`);
    if (plate.printHours != null)
      parts.push(formatDuration(plate.printHours));
    return parts.join(' · ') || 'Sin sliceo';
  }

  async onGenerateAll(): Promise<void> {
    const plates = this.platesResult;
    const file = this.currentFile;
    if (!plates || !file || this.generating) return;

    const sliced = plates.plates.filter((p) => p.sliced);
    if (!sliced.length) return;
    if (!this.categoryIds.length) {
      this.error =
        'Elegí al menos una categoría arriba: las piezas generadas la usan.';
      this.cdr.markForCheck();
      return;
    }

    const baseName = plate3mfBaseName(this.productName, file.name);
    const confirmed = await firstValueFrom(
      this.dialogs.openConfirm({
        title: 'Generar todas las placas',
        message:
          `Se van a crear ${sliced.length} piezas sin publicar («${baseName} · placa N») ` +
          'y se va a abrir un combo con una unidad de cada una para que lo revises y lo guardes. ' +
          'Este formulario se reemplaza por el del combo: lo que cargaste acá no se guarda.',
        confirmLabel: 'Crear piezas',
        cancelLabel: 'Cancelar',
      }),
    );
    if (!confirmed) return;

    this.generating = true;
    this.error = '';
    this.progressText = `Creando pieza 0 de ${sliced.length}…`;
    this.cdr.markForCheck();

    try {
      const catalog: ColorConfig[] =
        this.settingsFacade.peekGeneralSettings()?.colors ?? [];
      const result = await this.platesService.generate(
        sliced.map((plate) => ({
          plate: plate.plate,
          filaments: bambuFilamentsToFdmLines(plate.filaments, catalog),
          printTimeHours: plate.printHours,
          purgeGrams: normalizePurgeGrams(plate.purgeGrams),
          colorChanges: plate.colorChanges,
        })),
        baseName,
        this.categoryIds,
        (done, total) => {
          this.progressText = `Creando pieza ${Math.min(done + 1, total)} de ${total}…`;
          this.cdr.markForCheck();
        },
      );
      await this.finishGenerate(result, sliced.length, baseName);
    } catch (err: unknown) {
      this.error = extractApiErrorMessage(
        err as { error?: { message?: string | string[] } },
        'No se pudieron crear las piezas',
      );
    } finally {
      this.generating = false;
      this.progressText = '';
      this.cdr.markForCheck();
    }
  }

  private async finishGenerate(
    result: Plate3mfGenerateResult,
    total: number,
    baseName: string,
  ): Promise<void> {
    const pieces = result.created.map((c) => c.product);
    if (!pieces.length) {
      this.error = `No se creó ninguna pieza. ${result.failed
        .map((f) => `${f.name}: ${f.message}`)
        .join(' · ')}`;
      return;
    }

    if (result.failed.length) {
      const ok = result.created.map((c) => c.product.name).join(', ');
      const bad = result.failed
        .map((f) => `${f.name} (${f.message})`)
        .join('; ');
      const proceed = await firstValueFrom(
        this.dialogs.openConfirm({
          title: 'Se crearon solo algunas piezas',
          message:
            `Se crearon ${pieces.length} de ${total}: ${ok}. ` +
            `No se pudieron crear: ${bad}. ` +
            'Las creadas quedan en el catálogo sin publicar. ¿Abrimos el combo con esas piezas?',
          confirmLabel: 'Abrir el combo',
          cancelLabel: 'Quedarme acá',
        }),
      );
      if (!proceed) {
        this.error = `Se crearon: ${ok}. Fallaron: ${bad}.`;
        return;
      }
    }

    this.piecesGenerated.emit({
      pieces,
      baseName,
      categoryIds: [...this.categoryIds],
    });
  }

  private applyPlate(
    file: File,
    plates: Bambu3mfPlatesResult,
    plate: Bambu3mfPlate,
  ): void {
    const result = plateToParseResult(plates, plate);
    const catalog: ColorConfig[] =
      this.settingsFacade.peekGeneralSettings()?.colors ?? [];
    const filaments = bambuFilamentsToFdmLines(result.filaments, catalog);

    const kept =
      !result.sliced && keepsLoadedGrams(filaments, this.existingFilaments);
    this.cardSummary = kept ? this.buildKeptSummary() : this.buildSummary(result);
    if (kept) {
      this.noteKind = 'warn';
      this.noteText = KEPT_DATA_NOTICE;
    } else if (result.warnings.length) {
      this.noteKind = 'warn';
      this.noteText = result.warnings.join(' ');
    } else if (result.sliced) {
      this.noteKind = 'ok';
      this.noteText =
        result.filaments.length > 1
          ? 'Completamos gramos, tiempo y colores desde el archivo. Los gramos ya incluyen la purga. Podés corregir cualquier valor.'
          : 'Completamos gramos, tiempo y colores desde el archivo. Podés corregir cualquier valor.';
    } else {
      this.noteKind = 'warn';
      this.noteText = '';
    }

    this.applied.emit({
      file,
      result,
      filaments,
      printTimeHours: result.printHours,
      purgeGrams: normalizePurgeGrams(result.purgeGrams),
      colorChanges: result.colorChanges,
      alreadyStored: this.currentStored,
    });
  }

  /** Sin laminar: la tarjeta muestra lo que sigue cargado. */
  private buildKeptSummary(): string {
    const colors = this.existingFilaments.filter(
      (row) => (Number(row.grams) || 0) > 0,
    ).length;
    const loaded = buildSavedSummary(
      this.existingPrintHours,
      totalFdmFilamentGrams(this.existingFilaments),
      colors,
    );
    return `Sin laminar · seguís con ${loaded?.replace('Guardado: ', '')}`;
  }

  private buildSummary(result: Bambu3mfParseResult): string {
    const parts: string[] = [];
    if (result.printHours != null) {
      parts.push(formatDuration(result.printHours));
    }
    if (result.totalGrams != null) {
      parts.push(`${formatNumber(result.totalGrams)} g`);
    }
    const colors = result.filaments.length;
    if (colors > 0) {
      parts.push(`${colors} ${colors === 1 ? 'color' : 'colores'}`);
    }
    parts.push(`placa ${result.plate} de ${result.plateCount}`);
    return `Leído: ${parts.join(' · ')}`;
  }
}

function buildSavedSummary(
  hours: number,
  grams: number,
  colorCount: number,
): string | null {
  const h = Number(hours) || 0;
  const g = Number(grams) || 0;
  const n = Math.max(0, Math.trunc(Number(colorCount) || 0));
  if (h <= 0 && g <= 0 && n <= 0) return null;
  const parts: string[] = [];
  if (h > 0) parts.push(formatDuration(h));
  if (g > 0) parts.push(`${formatNumber(g)} g`);
  if (n > 0) parts.push(`${n} ${n === 1 ? 'color' : 'colores'}`);
  return parts.length ? `Guardado: ${parts.join(' · ')}` : null;
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('es-AR', {
    maximumFractionDigits: 1,
  }).format(n);
}
