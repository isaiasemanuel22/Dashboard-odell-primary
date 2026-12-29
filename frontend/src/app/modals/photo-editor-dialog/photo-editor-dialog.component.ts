import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { FormDialogShellComponent } from '../form-dialog-shell/form-dialog-shell.component';
import { FormDialogService } from '../form-dialog.service';
import { guardDialogDismiss } from '../dialog-dismiss-guard';
import { closeDialogOnNavigation } from '../unsaved-dialog-guard';
import { confirmMobileFormDiscard } from '../../components/mobile-form-shell/confirm-mobile-form-discard';
import { WorkerBackgroundRemover } from '../../photo-editor/background-removal/worker-background-remover';
import { PhotoEditorComponent } from '../../photo-editor/photo-editor.component';
import { PhotoEditorSession } from '../../photo-editor/photo-editor.session';
import {
  MAX_UPLOAD_BYTES,
  downloadFile,
  exportFile,
  exportPhoto,
  loadBrandLogo,
  nameFromUrl,
  openPhotoFile,
  openPhotoUrl,
} from '../../photo-editor/photo-files.util';
import { FileUploadSession } from '../../components/dashboard-form/file-upload/file-upload.session';

export interface PhotoEditorDialogData {
  /** URL de una foto ya subida o archivo pendiente. */
  source: string | File;
  onReplace: (file: File) => Promise<void>;
  onCopy: (file: File) => Promise<void>;
}

@Component({
  standalone: true,
  imports: [FormDialogShellComponent, PhotoEditorComponent],
  template: `
    <app-form-dialog-shell title="Editar foto" size="xl" [stickyHeader]="true" (close)="cancel()">
      @if (error) {
        <p class="photo-dialog__error" role="alert">{{ error }}</p>
      }
      @if (session.active) {
        <db-photo-editor [session]="session">
          <button editorActions type="button" class="ed-b" [disabled]="busy" (click)="download()">
            Descargar
          </button>
          <button editorActions type="button" class="ed-b" [disabled]="busy || !edited" (click)="save(true)">
            Guardar como copia
          </button>
          <button editorActions type="button" class="ed-b pri" [disabled]="busy || !edited" (click)="save(false)">
            Guardar en el producto
          </button>
        </db-photo-editor>
        <p class="photo-dialog__hint">
          Si querés conservar la original, usá Guardar como copia.
        </p>
        @if (busy) {
          <p class="photo-dialog__hint" role="status">{{ busy }}</p>
        }
      } @else if (!error) {
        <p class="photo-dialog__hint" role="status">Abriendo la foto…</p>
      }
    </app-form-dialog-shell>
  `,
  styles: [
    `
      .photo-dialog__error {
        margin: 0 0 8px;
        color: #dc2626;
        font-size: 14px;
      }
      .photo-dialog__hint {
        margin: 8px 0 0;
        color: #64748b;
        font-size: 13px;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoEditorDialogComponent implements OnInit {
  private readonly data = inject<PhotoEditorDialogData>(DIALOG_DATA);
  private readonly dialogRef = inject(DialogRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly formDialogs = inject(FormDialogService);

  readonly session = new PhotoEditorSession(inject(WorkerBackgroundRemover));
  error = '';
  busy = '';
  private confirming = false;
  private closed = false;

  constructor() {
    guardDialogDismiss(this.dialogRef, this.destroyRef, () => this.cancel());
    closeDialogOnNavigation(
      () => !this.closed && this.edited,
      'la foto editada',
      () => this.close(),
    );
    this.session.changes
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.cdr.markForCheck());
    this.destroyRef.onDestroy(() => {
      this.closed = true;
      this.session.dispose();
    });
  }

  get edited(): boolean {
    const photo = this.session.active;
    return !!photo && this.session.isEdited(photo);
  }

  async ngOnInit(): Promise<void> {
    const source = this.data.source;
    const name = typeof source === 'string' ? nameFromUrl(source) : source.name;
    try {
      const bitmap =
        typeof source === 'string'
          ? await openPhotoUrl(source)
          : await openPhotoFile(source);
      if (this.closed) bitmap.close();
      else this.session.add(name, bitmap);
    } catch (error) {
      this.error = (error as Error).message;
    }
    this.cdr.markForCheck();
  }

  async download(): Promise<void> {
    await this.run('Preparando la descarga…', async () => {
      downloadFile(await this.render());
    });
  }

  async save(copy: boolean): Promise<void> {
    await this.run('Guardando…', async () => {
      const file = await this.render(MAX_UPLOAD_BYTES);
      await (copy ? this.data.onCopy(file) : this.data.onReplace(file));
      this.close();
    });
  }

  cancel(): void {
    if (this.closed || this.confirming || this.busy) return;
    this.confirming = true;
    confirmMobileFormDiscard(this.formDialogs, {
      hasChanges: this.edited,
      entityLabel: 'la foto editada',
    }).subscribe((confirmed) => {
      this.confirming = false;
      if (confirmed) this.close();
    });
  }

  private async render(maxBytes?: number): Promise<File> {
    const photo = this.session.active!;
    if (this.session.effective(photo).removeBg) {
      await this.session.ensureCutout(photo);
      if (photo.bgStatus === 'error') throw new Error(photo.bgError);
    }
    const layers = this.session.layers(photo, await loadBrandLogo());
    const result = await exportPhoto(layers, this.session.format, maxBytes);
    return exportFile(photo.name, result);
  }

  private async run(label: string, task: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = label;
    this.error = '';
    this.cdr.markForCheck();
    try {
      await task();
    } catch (error) {
      this.error =
        error instanceof Error ? error.message : FileUploadSession.uploadError(error);
    }
    this.busy = '';
    this.cdr.markForCheck();
  }

  private close(): void {
    if (this.closed) return;
    this.closed = true;
    this.dialogRef.close();
  }
}
