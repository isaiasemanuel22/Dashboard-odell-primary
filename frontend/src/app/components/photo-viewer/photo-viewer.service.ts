import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { Injectable, inject } from '@angular/core';
import { BreakpointService } from '../../core/services/breakpoint.service';
import { LayoutUiService } from '../../layout/layout-ui.service';
import type { PhotoViewerData } from './photo-viewer.component';

/** Marca de la entrada de historial que «Atrás» consume para cerrar el visor. */
export const PHOTO_VIEWER_STATE = 'odellPhotoViewer';

/** Abre las fotos en grande sobre la pantalla actual. */
@Injectable({ providedIn: 'root' })
export class PhotoViewerService {
  private readonly dialog = inject(Dialog);
  private readonly layoutUi = inject(LayoutUiService);
  private readonly breakpoint = inject(BreakpointService);
  private ref: DialogRef<void> | null = null;
  /** Descarta aperturas que quedaron viejas mientras bajaba el visor. */
  private turn = 0;

  async open(urls: string[], index = 0, name = 'Foto'): Promise<void> {
    if (!urls.length || this.ref) return;
    const turn = ++this.turn;
    const { PhotoViewerComponent } = await import('./photo-viewer.component');
    if (turn !== this.turn || this.ref) return;

    // Entrada repetida, misma URL: «Atrás» la saca, el CDK cierra el visor y el
    // router no navega. Así tampoco corren los guards de la pantalla de abajo.
    history.pushState({ ...history.state, [PHOTO_VIEWER_STATE]: true }, '');
    const mobile = this.breakpoint.isMobile();
    if (mobile) this.layoutUi.pushOverlay();

    const ref = this.dialog.open<void, PhotoViewerData>(PhotoViewerComponent, {
      data: { urls, index, name },
      ariaLabel: `Fotos de ${name}`,
      width: '100vw',
      height: '100dvh',
      maxWidth: '100vw',
      maxHeight: '100dvh',
      hasBackdrop: true,
    });
    this.ref = ref;
    ref.closed.subscribe(() => {
      this.ref = null;
      if (mobile) this.layoutUi.popOverlay();
      if (history.state?.[PHOTO_VIEWER_STATE]) history.back();
    });
  }

  close(): void {
    this.turn++;
    this.ref?.close();
  }
}
