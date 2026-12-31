import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { FormDialogService } from '../modals/form-dialog.service';
import { confirmMobileFormDiscard } from '../components/mobile-form-shell/confirm-mobile-form-discard';
import { FileUploadSession } from '../components/dashboard-form/file-upload/file-upload.session';
import { WorkerBackgroundRemover } from './background-removal/worker-background-remover';
import { PhotoEditorComponent } from './photo-editor.component';
import { PhotoEditorSession } from './photo-editor.session';
import {
  MAX_UPLOAD_BYTES,
  downloadFile,
  exportFile,
  exportPhoto,
  loadBrandLogo,
  nameFromUrl,
  openPhotoFile,
} from './photo-files.util';
import { PhotoUrlService } from './photo-url.service';
import type { PartChoice } from './parts-menu.component';

/** Editor de una foto metido dentro de un formulario (§32). */
@Component({
  selector: 'app-inline-photo-editor',
  standalone: true,
  imports: [PhotoEditorComponent],
  template: `
    <div #region class="inline-editor" tabindex="-1" role="region" aria-label="Editor de fotos" (keydown)="onKey($event)">
      @if (warning) {
        <p class="inline-editor__warning" role="alert">{{ warning }}</p>
      }
      @if (error) {
        <p class="inline-editor__error" role="alert">{{ error }}</p>
      }
      @if (session.active) {
        <db-photo-editor
          variant="form"
          [session]="session"
          [heading]="heading"
          [listPhotos]="listPhotos"
          note="Si querés conservar la original, usá Guardar como copia."
          (closeRequested)="requestClose()"
        >
          <button editorActions type="button" class="ed-b" [disabled]="!!busy" (click)="download()">
            Descargar
          </button>
          <button editorActions type="button" class="ed-b" [disabled]="!!busy || !edited" (click)="save(true)">
            Guardar como copia
          </button>
          <button editorActions type="button" class="ed-b pri" [disabled]="!!busy || !edited" (click)="save(false)">
            Guardar en el producto
          </button>
        </db-photo-editor>
        @if (busy) {
          <p class="inline-editor__hint" role="status">{{ busy }}</p>
        }
      } @else {
        <div class="inline-editor__pending">
          @if (!error) {
            <p class="inline-editor__hint" role="status">Abriendo la foto…</p>
          }
          <button type="button" class="inline-editor__close" (click)="requestClose()">Cerrar el editor</button>
        </div>
      }
    </div>
  `,
  styleUrl: './inline-photo-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InlinePhotoEditorComponent implements OnInit, AfterViewInit {
  /** URL de una foto ya subida o archivo pendiente. */
  @Input({ required: true }) source!: string | File;
  @Input({ required: true }) onReplace!: (file: File) => Promise<void>;
  @Input({ required: true }) onCopy!: (file: File) => Promise<void>;
  @Input() heading = '';
  /** Las otras fotos del producto, para sumar a esta. */
  @Input() listPhotos: (() => readonly PartChoice[]) | null = null;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('region', { static: true }) private region!: ElementRef<HTMLElement>;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly formDialogs = inject(FormDialogService);
  private readonly photoUrls = inject(PhotoUrlService);

  readonly session = new PhotoEditorSession(inject(WorkerBackgroundRemover));
  error = '';
  busy = '';
  warning = '';
  private confirming = false;
  private destroyed = false;

  constructor() {
    this.session.changes.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.edited) this.warning = '';
      this.cdr.markForCheck();
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.session.dispose();
    });
  }

  /** Hay cambios en la foto que todavía no llegaron al producto. */
  get edited(): boolean {
    const photo = this.session.active;
    return !!photo && this.session.isEdited(photo);
  }

  async ngOnInit(): Promise<void> {
    const source = this.source;
    const name = typeof source === 'string' ? nameFromUrl(source) : source.name;
    try {
      const bitmap =
        typeof source === 'string'
          ? await this.photoUrls.open(source)
          : await openPhotoFile(source);
      if (this.destroyed) {
        bitmap.close();
        return;
      }
      this.session.add(name, bitmap);
    } catch (error) {
      this.error = (error as Error).message;
    }
    this.cdr.markForCheck();
  }

  ngAfterViewInit(): void {
    this.reveal();
  }

  /** Lo trae a la vista y le pasa el foco. */
  reveal(): void {
    this.host.nativeElement.scrollIntoView({ block: 'start', behavior: 'smooth' });
    this.region.nativeElement.focus({ preventScroll: true });
  }

  warn(message: string): void {
    this.warning = message;
    this.cdr.markForCheck();
    // Si el bloque estaba plegado, primero tiene que abrirse.
    setTimeout(() => {
      if (!this.destroyed) this.reveal();
    });
  }

  /** `true` si se puede cerrar; con cambios sin guardar, pregunta antes. */
  async confirmDiscard(): Promise<boolean> {
    if (this.busy || this.confirming) return false;
    this.confirming = true;
    const confirmed = await firstValueFrom(
      confirmMobileFormDiscard(this.formDialogs, {
        hasChanges: this.edited,
        entityLabel: 'la foto editada',
      }),
    );
    this.confirming = false;
    return !!confirmed;
  }

  async requestClose(): Promise<void> {
    if ((await this.confirmDiscard()) && !this.destroyed) this.closed.emit();
  }

  /** Enter y Escape no llegan al formulario ni al diálogo que lo contiene. */
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      void this.requestClose();
    } else if (event.key === 'Enter') {
      if (!(event.target as HTMLElement).closest('button')) event.preventDefault();
      event.stopPropagation();
    }
  }

  async download(): Promise<void> {
    await this.run('Preparando la descarga…', async () => {
      downloadFile(await this.render());
    });
  }

  async save(copy: boolean): Promise<void> {
    await this.run('Guardando…', async () => {
      const file = await this.render(MAX_UPLOAD_BYTES);
      await (copy ? this.onCopy(file) : this.onReplace(file));
      if (!this.destroyed) this.closed.emit();
    });
  }

  private async render(maxBytes?: number): Promise<File> {
    const photo = this.session.active!;
    await this.session.ensureReady(photo);
    const layers = await this.session.exportLayers(photo, await loadBrandLogo());
    const result = await exportPhoto(layers, this.session.format, maxBytes);
    return exportFile(photo.name, result);
  }

  private async run(label: string, task: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = label;
    this.error = '';
    this.warning = '';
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
}
