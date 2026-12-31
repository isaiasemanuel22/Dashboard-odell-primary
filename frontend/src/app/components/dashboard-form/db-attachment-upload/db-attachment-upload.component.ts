import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  forwardRef,
  inject,
  Input,
  OnDestroy,
  Output,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
} from '@angular/forms';
import { ProductAttachment } from '../../../core/models';
import { createProductAttachmentId } from '../../../shared/utils/product-attachment.helpers';
import { DbButtonComponent } from '../../db-button/db-button.component';
import { DbIconTrashComponent } from '../../db-icon-trash/db-icon-trash.component';
import { DbFormErrorComponent } from '../db-form-error/db-form-error.component';
import { DbFormFieldComponent } from '../db-form-field/db-form-field.component';
import { FileUploadSession } from '../file-upload/file-upload.session';
import {
  DbAttachmentUploadFn,
  DbAttachmentUploadStagedItem,
} from './db-attachment-upload.types';
import { formatFileSizeEsAr } from '../../../shared/utils/file-size.util';
import {
  GCODE_NOT_STORED_MESSAGE,
  isGcodeFileName,
} from '../../../shared/utils/gcode-file.util';

let dbAttachmentUploadId = 0;

@Component({
  selector: 'db-attachment-upload',
  standalone: true,
  imports: [
    FormsModule,
    NgTemplateOutlet,
    DbFormFieldComponent,
    DbFormErrorComponent,
    DbButtonComponent,
    DbIconTrashComponent,
  ],
  templateUrl: './db-attachment-upload.component.html',
  styleUrl: './db-attachment-upload.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DbAttachmentUploadComponent),
      multi: true,
    },
  ],
})
export class DbAttachmentUploadComponent
  implements ControlValueAccessor, OnDestroy
{
  @Input() label = '';
  @Input() hint = '';
  @Input() error = '';
  @Input() multiple = true;
  @Input() addLabel = '+ Agregar archivo';
  @Input() uploadLabel = 'Subir archivos';
  @Input() uploadingLabel = 'Subiendo...';
  @Input() disabled = false;
  @Input() maxFiles?: number;
  @Input() uploadFn?: DbAttachmentUploadFn;
  @Input() previewBeforeUpload = true;

  @Output() attachmentsChange = new EventEmitter<ProductAttachment[]>();

  readonly inputId = `db-attachment-upload-${++dbAttachmentUploadId}`;
  attachments: ProductAttachment[] = [];
  staged: DbAttachmentUploadStagedItem[] = [];
  uploadError = '';
  /** Aparte de `uploadError`: subir el resto de la tanda no lo borra. */
  rejectedNotice = '';

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly running = new Set<Promise<void>>();
  /** Archivos subiéndose sin pasar por «pendientes»: cuentan para el máximo. */
  private sending = 0;
  private onChange: (value: ProductAttachment[]) => void = () => {};
  private onTouched: () => void = () => {};

  ngOnDestroy(): void {
    this.clearStaged(false);
  }

  get totalCount(): number {
    return this.attachments.length + this.staged.length + this.sending;
  }

  get uploading(): boolean {
    return this.running.size > 0;
  }

  get canAddMore(): boolean {
    if (this.disabled) return false;
    if (this.maxFiles === undefined) return true;
    return this.totalCount < this.maxFiles;
  }

  get hasStaged(): boolean {
    return this.staged.length > 0;
  }

  get hasPendingUploads(): boolean {
    return this.hasStaged || this.uploading;
  }

  writeValue(value: ProductAttachment[] | null): void {
    this.attachments = value ? [...value] : [];
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: ProductAttachment[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  /** Se puede quitar con una subida en curso: al terminar solo agrega. */
  removeAttachment(index: number): void {
    if (this.disabled) return;
    this.attachments = this.attachments.filter((_, i) => i !== index);
    this.emitChange();
  }

  removeStaged(id: string): void {
    if (this.disabled || this.uploading) return;
    this.staged = this.staged.filter((entry) => entry.id !== id);
  }

  clearStaged(emitTouch = true): void {
    this.staged = [];
    if (emitTouch) {
      this.onTouched();
    }
  }

  async ensureUploaded(): Promise<boolean> {
    const waited = this.uploading;
    await Promise.all(this.running);
    if (!this.staged.length) return !waited || !this.uploadError;
    if (!this.uploadFn) {
      this.uploadError = 'No hay servicio de subida configurado';
      return false;
    }
    await this.uploadStaged();
    return this.staged.length === 0 && !this.uploadError;
  }

  async uploadStaged(): Promise<void> {
    if (!this.uploadFn || !this.staged.length || this.uploading) return;

    const batch = [...this.staged];
    await this.send(
      batch.map((item) => item.file),
      () => {
        this.staged = this.staged.filter((item) => !batch.includes(item));
      },
    );
  }

  onFileInputChange(event: Event): void {
    this.addFiles(FileUploadSession.fromInput(event));
  }

  addFiles(selected: File[]): void {
    if (!selected.length || !this.canAddMore) return;

    const storable = selected.filter((file) => !isGcodeFileName(file.name));
    this.rejectedNotice =
      storable.length < selected.length ? GCODE_NOT_STORED_MESSAGE : '';

    const filesToProcess = FileUploadSession.withinLimit(
      storable,
      this.totalCount,
      this.maxFiles,
    );
    if (!filesToProcess.length) return;

    if (this.uploadFn && this.previewBeforeUpload) {
      this.stageFiles(filesToProcess);
    } else if (this.uploadFn) {
      void this.uploadFilesImmediately(filesToProcess);
    }

    this.onTouched();
  }

  formatFileSize(bytes: number): string {
    return formatFileSizeEsAr(bytes);
  }

  private stageFiles(selected: File[]): void {
    const next = selected.map((file) => ({
      id: FileUploadSession.stagedId(),
      file,
    }));
    this.staged = [...this.staged, ...next];
  }

  private async uploadFilesImmediately(selected: File[]): Promise<void> {
    this.sending += selected.length;
    await this.send(selected);
    this.sending -= selected.length;
    this.cdr.markForCheck();
  }

  /** Sube y agrega al final. Nunca rechaza: el error queda en `uploadError`. */
  private send(files: File[], uploadedOk?: () => void): Promise<void> {
    this.uploadError = '';
    const task = Promise.all(files.map((file) => this.uploadFn!(file))).then(
      (uploaded) => {
        uploadedOk?.();
        // La lista de ahora: mientras subía pudieron quitar o agregar.
        this.attachments = [
          ...this.attachments,
          ...uploaded.map((meta) => ({
            id: createProductAttachmentId(),
            ...meta,
          })),
        ];
        this.emitChange();
      },
      (err: unknown) => {
        this.uploadError = FileUploadSession.uploadError(err);
      },
    );
    this.running.add(task);
    return task.then(() => {
      this.running.delete(task);
      // Adentro de una pantalla OnPush, si no la lista queda vieja.
      this.cdr.markForCheck();
    });
  }

  private emitChange(): void {
    const next = [...this.attachments];
    this.onChange(next);
    this.attachmentsChange.emit(next);
  }
}
