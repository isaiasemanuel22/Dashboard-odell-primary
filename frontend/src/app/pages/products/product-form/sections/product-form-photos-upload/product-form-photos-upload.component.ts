import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  ViewChild,
  inject,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import {
  DbFileUploadComponent,
  FileUploadSession,
} from '@dashboard-form';
import type { DbFileUploadFn } from '@dashboard-form';
import { resolveMediaUrl } from '../../../../../shared/utils/media-url.util';
import type { PartChoice } from '../../../../../photo-editor/parts-menu.component';
import { ProductFormFacade } from '../../product-form.facade';
import type { DbFileUploadEditTarget } from '../../../../../components/dashboard-form/db-file-upload/db-file-upload.types';
// Se usa solo dentro de `@defer`: el editor se descarga al abrirlo.
import { InlinePhotoEditorComponent } from '../../../../../photo-editor/inline-photo-editor.component';

export const UNSAVED_PHOTO_MESSAGE =
  'Tenés una foto a medio editar. Tocá «Guardar en el producto» o cerrá el editor.';

interface PhotoEdit {
  /** Cambia con cada foto elegida: el editor se arma de nuevo. */
  id: number;
  target: DbFileUploadEditTarget;
  /** Última posición conocida, para cuando la foto ya cambió de URL. */
  index: number;
}

@Component({
  selector: 'app-product-form-photos-upload',
  standalone: true,
  imports: [ReactiveFormsModule, DbFileUploadComponent, InlinePhotoEditorComponent],
  templateUrl: './product-form-photos-upload.component.html',
  styleUrl: './product-form-photos-upload.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFormPhotosUploadComponent {
  @Input({ required: true }) facade!: ProductFormFacade;
  @Input({ required: true }) uploadFn!: DbFileUploadFn;

  @ViewChild(DbFileUploadComponent) private upload?: DbFileUploadComponent;
  /** Por referencia de plantilla: nombrar la clase acá anularía el `@defer`. */
  @ViewChild('editor') private editor?: InlinePhotoEditorComponent;

  readonly session = new FileUploadSession();
  private readonly cdr = inject(ChangeDetectorRef);
  editing: PhotoEdit | null = null;
  private editCount = 0;
  private switching = false;

  /** Una foto pendiente editada no está en el formulario: igual es un cambio. */
  /** Fotos elegidas que se suben recién al guardar. */
  get hasPendingUploads(): boolean {
    return !!this.upload?.hasPendingUploads;
  }

  get hasEditedPhotos(): boolean {
    return !!this.upload?.editedPending && this.upload.hasPendingUploads;
  }

  /** El editor abierto tiene cambios que todavía no llegaron al producto. */
  get hasUnsavedEdit(): boolean {
    return !!this.editor?.edited;
  }

  get heading(): string {
    const index = this.editingIndex();
    return `Editando la foto ${index + 1}${index === 0 ? ' (portada)' : ''}`;
  }

  /** Las otras fotos del producto, para sumar a la que se edita. */
  readonly otherPhotos = (): PartChoice[] => {
    const upload = this.upload;
    if (!upload) return [];
    const all = [
      ...upload.files.map((url) => ({ key: url, thumb: resolveMediaUrl(url) ?? url, source: url })),
      ...upload.staged.map((item) => ({ key: item.id, thumb: item.previewUrl, source: item.file })),
    ];
    return all
      .map((item, index) => ({ ...item, name: `Foto ${index + 1}` }))
      .filter((item) => item.key !== this.editing?.target.key);
  };

  warnUnsavedEdit(): void {
    this.editor?.warn(UNSAVED_PHOTO_MESSAGE);
  }

  async editPhoto(target: DbFileUploadEditTarget): Promise<void> {
    if (this.switching) return;
    if (this.editing?.target.key === target.key) {
      this.editor?.reveal();
      return;
    }
    this.switching = true;
    const discard = (await this.editor?.confirmDiscard()) ?? true;
    this.switching = false;
    if (!discard) return;
    this.editing = {
      id: ++this.editCount,
      target,
      index: this.upload?.indexOfKey(target.key) ?? 0,
    };
    this.cdr.markForCheck();
  }

  /** Antes de eliminar la foto que se está editando, pregunta si hay cambios. */
  readonly beforeRemove = (keys: string[]): boolean | Promise<boolean> => {
    if (!this.editing || !keys.includes(this.editing.target.key)) return true;
    const editor = this.editor;
    if (!editor || (!editor.edited && !editor.busy)) {
      this.closeEditor();
      return true;
    }
    return editor.confirmDiscard().then((confirmed) => {
      if (confirmed) this.closeEditor();
      return confirmed;
    });
  };

  readonly replace = (file: File): Promise<void> => this.apply(file, false);

  readonly copy = (file: File): Promise<void> => this.apply(file, true);

  onEditorClosed(): void {
    const index = this.editingIndex();
    this.closeEditor();
    // Después del repintado, con los botones ya habilitados.
    setTimeout(() => this.upload?.focusEdit(index));
  }

  /** La foto en edición se subió: ahora se la busca por su URL. */
  onStagedUploaded(uploaded: { id: string; url: string }[]): void {
    const editing = this.editing;
    const match = uploaded.find((item) => item.id === editing?.target.key);
    if (!editing || !match) return;
    editing.target = { kind: 'saved', key: match.url, source: match.url };
    this.cdr.markForCheck();
  }

  onDragOver(event: DragEvent): void {
    this.session.onDragOver(event);
    this.cdr.markForCheck();
  }

  onDragLeave(event: DragEvent): void {
    this.session.onDragLeave(event);
    this.cdr.markForCheck();
  }

  onDrop(event: DragEvent): void {
    const files = this.session.onDrop(event);
    if (files.length) this.upload?.addFiles(files);
    this.cdr.markForCheck();
  }

  async ensureUploaded(): Promise<boolean> {
    this.facade.imageUploadError = '';
    if (!this.upload?.hasPendingUploads) return true;

    this.facade.savingImages = true;
    this.cdr.markForCheck();
    const uploaded = await this.upload.ensureUploaded();
    this.facade.savingImages = false;

    if (!uploaded) {
      this.facade.imageUploadError =
        this.upload.uploadError ||
        'No se pudieron subir las imágenes pendientes. Revisá la conexión e intentá de nuevo.';
      this.cdr.markForCheck();
      return false;
    }

    this.facade.form.patchValue({ images: [...this.upload.files] });
    return true;
  }

  private editingIndex(): number {
    if (!this.editing) return 0;
    const index = this.upload?.indexOfKey(this.editing.target.key) ?? -1;
    return index >= 0 ? index : this.editing.index;
  }

  private closeEditor(): void {
    this.editing = null;
    this.cdr.markForCheck();
  }

  private async apply(file: File, copy: boolean): Promise<void> {
    const { editing, upload } = this;
    if (!editing || !upload) throw new Error('La foto ya no está en el producto.');
    if (upload.uploading) throw new Error('Esperá a que terminen de subir las fotos.');
    editing.index = this.editingIndex();
    try {
      await (copy
        ? upload.addEditedCopy(editing.target, file)
        : upload.replaceEdited(editing.target, file));
    } finally {
      this.cdr.markForCheck();
    }
  }
}
