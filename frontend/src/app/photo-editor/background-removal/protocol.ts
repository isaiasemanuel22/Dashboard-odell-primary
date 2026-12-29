/** Mensajes entre la pantalla y el worker que quita el fondo. */

/** Lado de la imagen que recibe el modelo. */
export const MODEL_SIDE = 1024;

export interface RemovalRequest {
  id: number;
  /** Píxeles RGBA de la foto a `MODEL_SIDE` × `MODEL_SIDE`. */
  pixels: Uint8ClampedArray;
}

export type RemovalResponse =
  | { id: number; type: 'progress'; phase: 'download' | 'process'; ratio?: number }
  | { id: number; type: 'done'; alpha: Uint8ClampedArray }
  | { id: number; type: 'error'; reason: 'prepare' | 'empty' | 'process' };
