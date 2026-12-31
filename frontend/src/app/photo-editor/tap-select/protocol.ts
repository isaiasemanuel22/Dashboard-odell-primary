/** Mensajes entre la pantalla y el worker que reconoce la pieza tocada (SlimSAM). */

/** Lado del cuadro que recibe el modelo. */
export const SAM_SIDE = 1024;
/** Lado de cada máscara que devuelve; cubre el cuadro entero. */
export const SAM_MASK_SIDE = 256;

export const SAM_CACHE = 'odell-modelo-slimsam-77-v1';
export const SAM_MODELS = {
  encoder: { path: '/modelos/slimsam-77-vision-encoder-q8.onnx', bytes: 8882165 },
  decoder: { path: '/modelos/slimsam-77-decoder-q8.onnx', bytes: 4903810 },
} as const;

export type SamRequest =
  | {
      type: 'prepare';
      id: number;
      key: string;
      /** RGBA de `SAM_SIDE` × `SAM_SIDE` con la foto arriba a la izquierda. */
      pixels: Uint8ClampedArray;
      /** Parte del cuadro que ocupa la foto. */
      width: number;
      height: number;
    }
  | { type: 'tap'; id: number; key: string; x: number; y: number };

export type SamResponse =
  | { id: number; type: 'progress'; ratio: number }
  | { id: number; type: 'ready' }
  | { id: number; type: 'masks'; data: Float32Array; scores: number[] }
  | { id: number; type: 'error' };
