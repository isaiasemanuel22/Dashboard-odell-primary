import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  ViewChild,
  inject,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { Dialog } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import {
  DbFileUploadComponent,
  FileUploadSession,
} from '@dashboard-form';
import type { DbFileUploadFn } from '@dashboard-form';
import { ProductFormFacade } from '../../product-form.facade';
import type { DbFileUploadEditTarget } from '../../../../../components/dashboard-form/db-file-upload/db-file-upload.types';
import { BreakpointService } from '../../../../../core/services/breakpoint.service';
import { formDialogConfig } from '../../../../../modals/form-dialog.config';

@Component({
  selector: 'app-product-form-photos-upload',
  standalone: true,
  imports: [ReactiveFormsModule, DbFileUploadComponent],
  templateUrl: './product-form-photos-upload.component.html',
  styleUrl: './product-form-photos-upload.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-drag]': 'session.dragOver',
    '(dragover)': 'onDragOver($event)',
    '(dragleave)': 'onDragLeave($event)',
    '(drop)': 'onDrop($event)',
  },
})
export class ProductFormPhotosUploadComponent {
  @Input({ required: true }) facade!: ProductFormFacade;
  @Input({ required: true }) uploadFn!: DbFileUploadFn;

  @ViewChild(DbFileUploadComponent) private upload?: DbFileUploadComponent;

  readonly session = new FileUploadSession();
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);
  private readonly breakpoint = inject(BreakpointService);
  private editorOpen = false;

  /** Una foto pendiente editada no está en el formulario: igual es un cambio. */
  get hasEditedPhotos(): boolean {
    return !!this.upload?.editedPending && this.upload.hasPendingUploads;
  }

  async editPhoto(target: DbFileUploadEditTarget): Promise<void> {
    if (this.editorOpen) return;
    this.editorOpen = true;
    const { PhotoEditorDialogComponent } = await import(
      '../../../../../modals/photo-editor-dialog/photo-editor-dialog.component'
    );
    const isMobile = this.breakpoint.isMobile();
    const base = formDialogConfig('xl', { isMobile, overlay: this.overlay });
    const apply = async (change: Promise<void> | undefined) => {
      try {
        await change;
      } finally {
        this.cdr.markForCheck();
      }
    };
    const ref = this.dialog.open(PhotoEditorDialogComponent, {
      ...base,
      panelClass: [...base.panelClass, 'form-dialog-panel--order-fullscreen'],
      ariaLabel: 'Editar foto',
      closeOnNavigation: false,
      data: {
        source: target.source,
        onReplace: (file: File) => apply(this.upload?.replaceEdited(target, file)),
        onCopy: (file: File) => apply(this.upload?.addEditedCopy(target, file)),
      },
    });
    ref.closed.subscribe(() => {
      this.editorOpen = false;
      this.cdr.markForCheck();
    });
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
}
