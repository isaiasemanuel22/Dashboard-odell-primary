/** Qué «Agrandar» se puede ofrecer para una foto, y en qué medida queda. */
import { Size, outputSize, photoRect } from './photo-composition.util';
import { MAX_SIDE, PhotoSettings } from './photo-settings';

export const UPSCALE_NOTE =
  'Más grande y un poco más nítida. No recupera detalles que la foto no tiene';

export interface UpscaleChoices {
  options: { factor: 2 | 4; label: string }[];
  /** Por qué no hay ninguno. */
  reason: string;
}

/** La medida final: sin recorte crece; con «Recortar para» es la elegida. */
export function upscaledSize(
  source: Size,
  { crop, upscale }: Pick<PhotoSettings, 'crop' | 'upscale'>,
): Size {
  const base = outputSize(source, crop);
  if (crop !== 'none') return base;
  const grow = Math.max(1, Math.min(upscale, MAX_SIDE / Math.max(base.width, base.height)));
  return { width: Math.round(base.width * grow), height: Math.round(base.height * grow) };
}

/** `cut` es el recorte que se ve, si el fondo está borrado. */
export function upscaleChoices(
  source: Size,
  settings: PhotoSettings,
  cut: boolean,
): UpscaleChoices {
  const { crop } = settings;
  const base = outputSize(source, crop);
  if (crop !== 'none') {
    const stretched = photoRect(base, source, settings, cut).width > source.width * 1.01;
    return stretched
      ? {
          options: [{ factor: 2, label: `Ampliar mejor a ${base.width} × ${base.height} px` }],
          reason: '',
        }
      : { options: [], reason: 'La foto ya alcanza para esa medida sin estirarla.' };
  }
  const options = ([2, 4] as const)
    .filter((factor) => Math.max(base.width, base.height) * factor <= MAX_SIDE)
    .map((factor) => ({
      factor,
      label: `${factor}× · ${base.width * factor} × ${base.height * factor} px`,
    }));
  return {
    options,
    reason: options.length
      ? ''
      : `La foto ya es grande (${base.width} × ${base.height} px): al doble pasaría el máximo de ${MAX_SIDE}.`,
  };
}
