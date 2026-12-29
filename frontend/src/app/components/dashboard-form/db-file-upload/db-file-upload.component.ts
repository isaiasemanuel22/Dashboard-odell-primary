import {
  Component,
  EventEmitter,
  forwardRef,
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
import { DbFormFieldComponent } from '../db-form-field/db-form-field.component';
import { DbFormErrorComponent } from '../db-form-error/db-form-error.component';
import { DbButtonComponent } from '../../db-button/db-button.component';
import { MediaUrlPipe } from '../../../shared/pipes/labels.pipe';
import { FileUploadSession } from '../file-upload/file-upload.session';
import {
  DbFileUploadEditTarget,
  DbFileUploadFn,
  DbFileUploadStagedItem,
} from './db-file-upload.types';

let dbFileUploadId = 0;

@Component({
  selector: 'db-file-upload',
  standalone: true,
  imports: [FormsModule, NgTemplateOutlet, DbFormFieldComponent, DbFormErrorComponent, DbButtonComponent, MediaUrlPipe],
  templateUrl: './db-file-upload.component.html',
  styleUrl: './db-file-upload.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DbFileUploadComponent),
      multi: true,
    },
  ],
})
export class DbFileUploadComponent implements ControlValueAccessor, OnDestroy {
  @Input() label = '';
  @Input() hint = '';
  @Input() error = '';
  @Input() accept = 'image/*';
  @Input() multiple = true;
  @Input() addLabel = '+ Agregar';
  @Input() uploadLabel = 'Subir imágenes';
  @Input() uploadingLabel = 'Subiendo...';
  @Input() thumbAlt = '';
  @Input() disabled = false;
  @Input() maxFiles?: number;
  @Input() uploadFn?: DbFileUploadFn;
  /** Si hay uploadFn, muestra preview local y espera confirmación antes de subir. */
  @Input() previewBeforeUpload = true;

  /** Muestra «Editar» en cada foto y «Portada» en la primera. */
  @Input() editable = false;

  @Output() filesSelected = new EventEmitter<File[]>();
  @Output() editRequested = new EventEmitter<DbFileUploadEditTarget>();

  /** Se reemplazó o copió una foto todavía sin subir. */
  editedPending = false;

  readonly inputId = `db-file-upload-${++dbFileUploadId}`;
  files: string[] = [];
  staged: DbFileUploadStagedItem[] = [];
  uploading = false;
  uploadError = '';

  private onChange: (value: string[]) => void = () => {};
  private onTouched: () => void = () => {};

  ngOnDestroy(): void {
    this.clearStaged(false);
  }

  get totalCount(): number {
    return this.files.length + this.staged.length;
  }

  get canAddMore(): boolean {
    if (this.disabled || this.uploading) return false;
    if (this.maxFiles === undefined) return true;
    return this.totalCount < this.maxFiles;
  }

  get hasStaged(): boolean {
    return this.staged.length > 0;
  }

  get hasPendingUploads(): boolean {
    return this.hasStaged;
  }

  writeValue(value: string[] | null): void {
    this.files = value ? [...value] : [];
  }

  registerOnChange(fn: (value: string[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  removeFile(index: number): void {
    if (this.disabled || this.uploading) return;
    this.files = this.files.filter((_, i) => i !== index);
    this.emitChange();
  }

  removeStaged(id: string): void {
    if (this.disabled || this.uploading) return;
    const item = this.staged.find((entry) => entry.id === id);
    if (item) {
      URL.revokeObjectURL(item.previewUrl);
    }
    this.staged = this.staged.filter((entry) => entry.id !== id);
  }

  clearStaged(emitTouch = true): void {
    for (const item of this.staged) {
      URL.revokeObjectURL(item.previewUrl);
    }
    this.staged = [];
    if (emitTouch) {
      this.onTouched();
    }
  }

  /**
   * Cambia la foto editada en su mismo lugar. Si ya estaba subida se sube
   * enseguida; si estaba pendiente, solo cambia el archivo.
   */
  replaceEdited(target: DbFileUploadEditTarget, file: File): Promise<void> {
    return this.putEdited(target, file, false);
  }

  /** Agrega la foto editada justo después de la original. */
  addEditedCopy(target: DbFileUploadEditTarget, file: File): Promise<void> {
    return this.putEdited(target, file, true);
  }

  private async putEdited(
    target: DbFileUploadEditTarget,
    file: File,
    copy: boolean,
  ): Promise<void> {
    const gone = () => new Error('La foto ya no está en el producto.');
    if (copy && this.maxFiles !== undefined && this.totalCount >= this.maxFiles) {
      throw new Error('No entran más fotos.');
    }

    if (target.kind === 'pending') {
      const index = this.staged.findIndex((item) => item.id === target.key);
      if (index < 0) throw gone();
      const next = {
        id: copy ? FileUploadSession.stagedId() : target.key,
        file,
        previewUrl: URL.createObjectURL(file),
      };
      if (!copy) URL.revokeObjectURL(this.staged[index].previewUrl);
      const staged = [...this.staged];
      staged.splice(copy ? index + 1 : index, copy ? 0 : 1, next);
      this.staged = staged;
      this.editedPending = true;
      this.onTouched();
      return;
    }

    if (!this.uploadFn) throw new Error('No se puede subir la foto.');
    this.uploading = true;
    try {
      const url = await this.uploadFn(file).catch((err: unknown) => {
        throw new Error(FileUploadSession.uploadError(err));
      });
      const index = this.files.indexOf(target.key);
      if (index < 0) throw gone();
      const files = [...this.files];
      files.splice(copy ? index + 1 : index, copy ? 0 : 1, url);
      this.files = files;
      this.emitChange();
      this.onTouched();
    } finally {
      this.uploading = false;
    }
  }

  async ensureUploaded(): Promise<boolean> {
    if (!this.staged.length) return true;
    if (!this.uploadFn) {
      this.uploadError = 'No hay servicio de subida configurado';
      return false;
    }
    await this.uploadStaged();
    return this.staged.length === 0 && !this.uploadError;
  }

  async uploadStaged(): Promise<void> {
    if (!this.uploadFn || !this.staged.length || this.uploading) return;

    this.uploadError = '';
    this.uploading = true;
    const batch = [...this.staged];

    try {
      const urls = await Promise.all(
        batch.map((item) => this.uploadFn!(item.file)),
      );
      for (const item of batch) {
        URL.revokeObjectURL(item.previewUrl);
      }
      this.staged = this.staged.filter((item) => !batch.includes(item));
      this.files = [...this.files, ...urls];
      this.emitChange();
    } catch (err: unknown) {
      this.uploadError = FileUploadSession.uploadError(err);
    } finally {
      this.uploading = false;
    }
  }

  onFileInputChange(event: Event): void {
    this.addFiles(FileUploadSession.fromInput(event));
  }

  addFiles(selected: File[]): void {
    if (!selected.length || !this.canAddMore) return;

    const accepted = selected.filter((file) =>
      FileUploadSession.accepts(file, this.accept),
    );
    if (!accepted.length) {
      this.uploadError = 'Solo se pueden soltar imágenes';
      return;
    }
    this.uploadError = '';

    const filesToProcess = FileUploadSession.withinLimit(
      accepted,
      this.totalCount,
      this.maxFiles,
    );
    if (!filesToProcess.length) return;

    if (this.uploadFn && this.previewBeforeUpload) {
      this.stageFiles(filesToProcess);
    } else if (this.uploadFn) {
      void this.uploadFilesImmediately(filesToProcess);
    } else {
      this.filesSelected.emit(filesToProcess);
    }

    this.onTouched();
  }

  private stageFiles(selected: File[]): void {
    const next = selected.map((file) => ({
      id: FileUploadSession.stagedId(),
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    this.staged = [...this.staged, ...next];
  }

  private async uploadFilesImmediately(selected: File[]): Promise<void> {
    if (!this.uploadFn) return;

    this.uploadError = '';
    this.uploading = true;

    try {
      const urls = await Promise.all(selected.map((file) => this.uploadFn!(file)));
      this.files = [...this.files, ...urls];
      this.emitChange();
    } catch (err: unknown) {
      this.uploadError = FileUploadSession.uploadError(err);
    } finally {
      this.uploading = false;
    }
  }

  private emitChange(): void {
    this.onChange([...this.files]);
  }
}
