import type { InpaintInput } from './inpaint.util';

export interface ResampleInput {
  width: number;
  height: number;
  outWidth: number;
  outHeight: number;
  /** RGBA. */
  data: Uint8ClampedArray;
}

export type PixelRequest = { id: number } & (
  | ({ kind: 'inpaint' } & InpaintInput)
  | ({ kind: 'resample' } & ResampleInput)
);

export interface PixelResponse {
  id: number;
  /** `null` si no se pudo. */
  data: Uint8ClampedArray | null;
}
