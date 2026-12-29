import { Injectable } from '@angular/core';

export interface BackgroundRemovalProgress {
  phase: 'download' | 'process';
  ratio?: number;
}

/** Error cuyo mensaje se muestra tal cual en pantalla. */
export class BackgroundRemovalError extends Error {}

/** Quita el fondo de una foto. La implementación real se enchufa acá. */
@Injectable({
  providedIn: 'root',
  useFactory: () => new UnavailableBackgroundRemover(),
})
export abstract class BackgroundRemover {
  /** Devuelve la foto con transparencia, del mismo tamaño que `source`. */
  abstract remove(
    source: ImageBitmap,
    onProgress?: (progress: BackgroundRemovalProgress) => void,
  ): Promise<HTMLCanvasElement>;
}

/** Provisoria. */
export class UnavailableBackgroundRemover extends BackgroundRemover {
  remove(): Promise<HTMLCanvasElement> {
    return Promise.reject(new BackgroundRemovalError('Todavía no está disponible'));
  }
}
