import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Dialog } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { firstValueFrom } from 'rxjs';
import { MobileBarComponent } from '../../components/mobile-bar/mobile-bar.component';
import { FileUploadSession } from '../../components/dashboard-form/file-upload/file-upload.session';
import { BreakpointService } from '../../core/services/breakpoint.service';
import { formDialogConfig } from '../../modals/form-dialog.config';
import { WorkerBackgroundRemover } from '../../photo-editor/background-removal/worker-background-remover';
import { PhotoEditorComponent } from '../../photo-editor/photo-editor.component';
import { EditorPhoto, PhotoEditorSession } from '../../photo-editor/photo-editor.session';
import {
  ACCEPTED_IMAGES,
  MAX_UPLOAD_BYTES,
  downloadFile,
  exportFile,
  exportPhoto,
  loadBrandLogo,
  openPhotoFile,
} from '../../photo-editor/photo-files.util';
import type { SettingsUnsavedChanges } from '../settings/settings-unsaved-changes';

@Component({
  selector: 'app-tools',
  standalone: true,
  imports: [MobileBarComponent, PhotoEditorComponent],
  templateUrl: './tools.component.html',
  styleUrl: './tools.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolsComponent implements SettingsUnsavedChanges {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);
  private readonly breakpoint = inject(BreakpointService);

  readonly session = new PhotoEditorSession(inject(WorkerBackgroundRemover));
  readonly drop = new FileUploadSession();
  readonly accept = ACCEPTED_IMAGES;
  /** Miniaturas por foto (object URL del archivo original). */
  readonly thumbs = new Map<string, string>();

  error = '';
  note = '';
  busy = false;
  private destroyed = false;

  constructor() {
    this.session.changes.pipe(takeUntilDestroyed()).subscribe(() => {
      this.note = '';
      this.cdr.markForCheck();
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      for (const url of this.thumbs.values()) URL.revokeObjectURL(url);
      this.thumbs.clear();
      this.session.dispose();
    });
  }

  hasUnsavedChanges(): boolean {
    return this.session.hasUnsaved;
  }

  onInput(event: Event): void {
    void this.addFiles(FileUploadSession.fromInput(event));
  }

  onDragOver(event: DragEvent): void {
    this.drop.onDragOver(event);
  }

  onDragLeave(event: DragEvent): void {
    this.drop.onDragLeave(event);
  }

  onDrop(event: DragEvent): void {
    void this.addFiles(this.drop.onDrop(event));
  }

  async addFiles(files: File[]): Promise<void> {
    if (!files.length) return;
    this.error = '';
    for (const file of files) {
      try {
        const bitmap = await openPhotoFile(file);
        if (this.destroyed) {
          bitmap.close();
          return;
        }
        const photo = this.session.add(file.name, bitmap);
        this.thumbs.set(photo.id, URL.createObjectURL(file));
      } catch (error) {
        this.error = (error as Error).message;
      }
    }
    this.cdr.markForCheck();
  }

  remove(photo: EditorPhoto): void {
    URL.revokeObjectURL(this.thumbs.get(photo.id) ?? '');
    this.thumbs.delete(photo.id);
    this.session.remove(photo.id);
  }

  /** La foto activa, o todas una por una si se aplica lo mismo a todas. */
  async download(): Promise<void> {
    const active = this.session.active;
    if (!active) return;
    const photos = this.session.applyAll ? [...this.session.photos] : [active];
    await this.run(async () => {
      for (const [index, photo] of photos.entries()) {
        downloadFile(await this.render(photo));
        this.session.markDelivered(photo);
        if (index < photos.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
    });
  }

  async saveToProduct(): Promise<void> {
    const photo = this.session.active;
    if (!photo) return;
    await this.run(async () => {
      const file = await this.render(photo, MAX_UPLOAD_BYTES);
      const { SaveToProductDialogComponent } = await import(
        './save-to-product-dialog.component'
      );
      const ref = this.dialog.open<string>(SaveToProductDialogComponent, {
        ...formDialogConfig('md', {
          isMobile: this.breakpoint.isMobile(),
          overlay: this.overlay,
        }),
        ariaLabel: 'Guardar en un producto',
        data: { file },
      });
      const name = await firstValueFrom(ref.closed);
      if (!name) return;
      this.session.markDelivered(photo);
      this.note = `La foto se guardó en «${name}».`;
    });
  }

  private async render(photo: EditorPhoto, maxBytes?: number): Promise<File> {
    if (this.session.effective(photo).removeBg) {
      await this.session.ensureCutout(photo);
      if (photo.bgStatus === 'error') {
        throw new Error(`${photo.name}: ${photo.bgError}`);
      }
    }
    const layers = this.session.layers(photo, await loadBrandLogo());
    const result = await exportPhoto(layers, this.session.format, maxBytes);
    return exportFile(photo.name, result);
  }

  private async run(task: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.note = '';
    this.cdr.markForCheck();
    try {
      await task();
    } catch (error) {
      this.error = (error as Error).message;
    }
    this.busy = false;
    this.cdr.markForCheck();
  }
}
