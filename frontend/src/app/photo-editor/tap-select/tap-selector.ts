import type { Point } from '../photo-corrections.util';

/** Las tres máscaras que propone el modelo para un punto. */
export interface TapMasks {
  /** Logits: 3 × lado × lado; positivo es «parte de la pieza». */
  readonly data: Float32Array;
  readonly scores: readonly number[];
  readonly side: number;
  /** Celdas de máscara por píxel de la foto. */
  readonly scale: number;
}

/** Reconoce qué pieza hay en un punto de la foto. */
export abstract class TapSelector {
  /** Deja la foto lista (se hace una sola vez por `key`). */
  abstract prepare(
    key: string,
    source: ImageBitmap,
    onProgress?: (ratio: number) => void,
  ): Promise<void>;

  /** `point` en píxeles de la foto, ya preparada. */
  abstract select(key: string, point: Point): Promise<TapMasks>;

  /** Un editor empieza a usarlo. */
  retain(): void {}

  /** Un editor se cerró. */
  release(): void {}
}
