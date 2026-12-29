export interface BackgroundRemovalProgress {
  phase: 'download' | 'process';
  ratio?: number;
}

/** Error cuyo mensaje se muestra tal cual en pantalla. */
export class BackgroundRemovalError extends Error {
  /** `retryable`: fue algo pasajero (red) y el botón sigue prendido. */
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(message);
  }
}

/** Quita el fondo de una foto. */
export abstract class BackgroundRemover {
  /** Devuelve la foto con transparencia, del mismo tamaño que `source`. */
  abstract remove(
    source: ImageBitmap,
    onProgress?: (progress: BackgroundRemovalProgress) => void,
  ): Promise<HTMLCanvasElement>;

  /** Un editor empieza a usarlo. */
  retain(): void {}

  /** Un editor se cerró. */
  release(): void {}
}
