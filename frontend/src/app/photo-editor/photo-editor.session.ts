/** Estado del editor: fotos, ajustes, deshacer y quitado de fondo. */
import { Subject } from 'rxjs';
import {
  BackgroundRemovalError,
  BackgroundRemovalProgress,
  BackgroundRemover,
} from './background-remover';
import {
  CompositionLayers,
  Drawable,
  logoRect,
  ProductLayer,
  Rect,
  Size,
  outputSize,
  photoRect,
} from './photo-composition.util';
import {
  PieceMask,
  Point,
  Stroke,
  StrokeMode,
  applyStrokes,
  paintStroke,
} from './photo-corrections.util';
import { Detail, buildDetail, withDetails } from './photo-details';
import { enhanceImage } from './photo-enhance.util';
import { createCanvas } from './photo-files.util';
import { PhotoLooks } from './photo-looks';
import {
  WHOLE,
  arrangeRow,
  freeBand,
  freeSpot,
  itemAt,
  placeBeside,
  productRect,
} from './photo-products.util';
import { textBox } from './photo-text.util';
import { PhotoPixels } from './pixels/photo-pixels';
import {
  DEFAULT_SETTINGS,
  CropId,
  ExtraItem,
  MAX_SIDE,
  MIN_SCALE,
  PhotoSettings,
  sameSettings,
} from './photo-settings';

const MAX_HISTORY = 30;
const NO_STROKES: readonly Stroke[] = [];
const NO_DETAILS: readonly Detail[] = [];

export interface EditorPhoto {
  readonly id: string;
  readonly name: string;
  readonly source: ImageBitmap;
  settings: PhotoSettings;
  /** Ajustes ya descargados o guardados. */
  delivered: PhotoSettings | null;
  deliveredStrokes: readonly Stroke[];
  /** Correcciones a mano de esta foto (no se copian con «aplicar a todas»). */
  strokes: readonly Stroke[];
  /** `cutout` con las correcciones; `null` si no hay ninguna. */
  corrected: HTMLCanvasElement | null;
  /** Detalles borrados, en orden. */
  details: readonly Detail[];
  deliveredDetails: readonly Detail[];
  /** La original y el recorte con los detalles borrados, ya armados. */
  healed: { details: readonly Detail[]; canvas: HTMLCanvasElement } | null;
  healedCut: { key: string; canvas: HTMLCanvasElement } | null;
  /** Sube cada vez que se repinta `corrected` o cambian los detalles. */
  revision: number;
  cutout: HTMLCanvasElement | null;
  bgStatus: 'idle' | 'working' | 'done' | 'error';
  bgProgress: BackgroundRemovalProgress | null;
  bgError: string;
  /** Falló por algo pasajero: se puede volver a intentar. */
  bgRetry: boolean;
}

interface Snapshot {
  settings: Map<string, PhotoSettings>;
  strokes: Map<string, readonly Stroke[]>;
  details: Map<string, readonly Detail[]>;
  activeId: string | null;
  applyAll: boolean;
}

let photoId = 0;
let partId = 0;

function newPhoto(
  id: string,
  name: string,
  source: ImageBitmap,
  settings: PhotoSettings,
): EditorPhoto {
  return {
    id,
    name,
    source,
    settings,
    delivered: null,
    deliveredStrokes: NO_STROKES,
    strokes: NO_STROKES,
    details: NO_DETAILS,
    deliveredDetails: NO_DETAILS,
    healed: null,
    healedCut: null,
    corrected: null,
    revision: 0,
    cutout: null,
    bgStatus: 'idle',
    bgProgress: null,
    bgError: '',
    bgRetry: false,
  };
}

/**
 * Los productos sumados son de cada foto: al copiar ajustes no viajan, ni la
 * posición del principal en una foto armada con varios.
 */
function keepExtras(next: PhotoSettings, own: PhotoSettings): PhotoSettings {
  if (next.extras === own.extras && next.mainAt === own.mainAt) return next;
  const copy = { ...next, extras: own.extras, mainAt: own.mainAt };
  if (!next.extras.length && !own.extras.length) return copy;
  const { scale, offsetX, offsetY, manual } = own;
  return { ...copy, scale, offsetX, offsetY, manual };
}

/** Mismos trazos o parches, en el mismo orden. */
function sameStrokes(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((stroke, i) => stroke === b[i]);
}

/** Libera lo armado para mostrar los detalles borrados. */
function releaseHealed(photo: EditorPhoto): void {
  for (const made of [photo.healed, photo.healedCut]) {
    if (made) made.canvas.width = made.canvas.height = 0;
  }
  photo.healed = photo.healedCut = null;
}

/** Libera la versión corregida. */
function release(photo: EditorPhoto): void {
  if (!photo.corrected) return;
  photo.corrected.width = 0;
  photo.corrected.height = 0;
  photo.corrected = null;
  photo.revision++;
}

/** Escala y desplazamiento para que lo visible del principal caiga en `target`. */
function mainPlacement(
  box: Size,
  source: Size,
  bounds: Rect,
  target: Rect,
): Pick<PhotoSettings, 'scale' | 'offsetX' | 'offsetY'> {
  const contain = Math.min(box.width / source.width, box.height / source.height);
  const width = target.width / bounds.width;
  const scale = Math.max(MIN_SCALE, (width / (source.width * contain)) * 100);
  const drawn = {
    width: (source.width * contain * scale) / 100,
    height: (source.height * contain * scale) / 100,
  };
  const x = target.x + target.width / 2 - (bounds.x + bounds.width / 2) * drawn.width;
  const y = target.y + target.height - (bounds.y + bounds.height) * drawn.height;
  return {
    scale,
    offsetX: (x + drawn.width / 2 - box.width / 2) / box.width,
    offsetY: (y + drawn.height / 2 - box.height / 2) / box.height,
  };
}

export class PhotoEditorSession {
  readonly changes = new Subject<void>();

  photos: EditorPhoto[] = [];
  activeId: string | null = null;
  applyAll = false;
  format: 'jpg' | 'png' = 'jpg';
  showOriginal = false;

  private readonly looks = new PhotoLooks();
  /** Productos sumados: se procesan como una foto, pero no se listan. */
  private readonly parts = new Map<string, EditorPhoto>();
  /** Producto sumado que se está corrigiendo; sin él se corrige la foto. */
  fixId: string | null = null;
  private history: Snapshot[] = [];
  /**
   * Fotos que esperan los recortes para acomodar. Con `only` se ubica solo ese
   * producto, si nadie lo movió; sin él, todos.
   */
  private readonly arranging = new Map<string, ExtraItem | null>();
  private lastTag: string | null = null;
  /** Foto del trazo que se está pintando. */
  private stroking: EditorPhoto | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly jobs = new Map<string, Promise<void>>();
  private readonly assets = new Set<ImageBitmap>();
  private disposed = false;

  constructor(
    private readonly remover: BackgroundRemover,
    private readonly pixels = new PhotoPixels(),
  ) {
    remover.retain();
  }

  get active(): EditorPhoto | null {
    return this.photos.find((photo) => photo.id === this.activeId) ?? null;
  }

  /** Sobre qué trabajan las correcciones. */
  get editing(): EditorPhoto | null {
    return (this.fixId ? this.parts.get(this.fixId) : null) ?? this.active;
  }

  part(id: string): EditorPhoto | null {
    return this.parts.get(id) ?? null;
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  get hasUnsaved(): boolean {
    return this.photos.some((photo) => this.isDirty(photo));
  }

  isEdited(photo: EditorPhoto): boolean {
    return photo.details.length > 0 || !sameSettings(this.effective(photo), DEFAULT_SETTINGS);
  }

  isDirty(photo: EditorPhoto): boolean {
    return (
      this.isEdited(photo) &&
      !(
        photo.delivered &&
        sameSettings(this.effective(photo), photo.delivered) &&
        sameStrokes(this.visibleStrokes(photo), photo.deliveredStrokes) &&
        sameStrokes(photo.details, photo.deliveredDetails)
      )
    );
  }

  /** La foto original, con los detalles borrados. */
  sourceOf(photo: EditorPhoto): ImageBitmap | HTMLCanvasElement {
    const { details, source } = photo;
    if (!details.length) return source;
    if (photo.healed?.details !== details) {
      photo.healed = {
        details,
        canvas: withDetails(source, details, false, photo.healed?.canvas),
      };
    }
    return photo.healed.canvas;
  }

  /** El recorte automático, con las correcciones y los detalles borrados. */
  cutoutResult(photo: EditorPhoto): HTMLCanvasElement | null {
    const base = photo.corrected ?? photo.cutout;
    if (!base || !photo.details.length) return base;
    const key = `${photo.revision}:${!!photo.corrected}`;
    if (photo.healedCut?.key !== key) {
      photo.healedCut = {
        key,
        canvas: withDetails(base, photo.details, true, photo.healedCut?.canvas),
      };
    }
    return photo.healedCut.canvas;
  }

  /**
   * Rellena lo pintado sobre la foto activa; cada trazo es un paso. `'stale'` si
   * mientras tanto cambió lo que había.
   */
  async eraseDetail(
    points: readonly Point[],
    radius: number,
  ): Promise<'done' | 'too-big' | 'empty' | 'stale'> {
    const photo = this.active;
    if (!photo) return 'empty';
    const before = photo.details;
    const cut = this.effective(photo).removeBg ? this.cutoutResult(photo) : null;
    const made = await buildDetail(this.pixels, this.sourceOf(photo), cut, points, radius);
    if (this.disposed || !this.photos.includes(photo) || photo.details !== before) return 'stale';
    if (made === 'too-big') return 'too-big';
    if (!made) return 'empty';
    this.remember();
    this.lastTag = null;
    this.showOriginal = false;
    this.setDetails(photo, [...before, made]);
    this.emit();
    return 'done';
  }

  /** Vuelve a la foto original: saca todos los detalles borrados; es un paso. */
  resetDetails(): void {
    const photo = this.active;
    if (!photo?.details.length) return;
    this.remember();
    this.lastTag = null;
    this.setDetails(photo, NO_DETAILS);
    this.emit();
  }

  private setDetails(photo: EditorPhoto, details: readonly Detail[]): void {
    if (sameStrokes(photo.details, details)) return;
    photo.details = details;
    photo.revision++;
    if (!details.length) releaseHealed(photo);
  }

  /** Las capas para exportar: con «Agrandar», el producto ya ampliado. */
  async exportLayers(photo: EditorPhoto, logo: Drawable | null): Promise<CompositionLayers> {
    const { upscale, crop } = this.effective(photo);
    if (upscale === 1) return this.layers(photo, logo);
    const base = outputSize(photo.source, crop);
    // Sin recorte crece toda la foto, sin pasar el tope.
    const grow =
      crop === 'none'
        ? Math.max(1, Math.min(upscale, MAX_SIDE / Math.max(base.width, base.height)))
        : 1;
    const layers = this.layers(photo, logo, false, grow);
    const image = layers.photo;
    const factor = Math.min(
      crop === 'none'
        ? grow
        : photoRect(base, image, layers.settings, layers.cutout).width / image.width,
      MAX_SIDE / Math.max(image.width, image.height),
    );
    if (factor <= 1.01) return layers;
    const big = await this.enlarge(image, factor);
    return {
      ...layers,
      photo: big,
      release: () => {
        layers.release?.();
        big.width = big.height = 0;
      },
    };
  }

  private async enlarge(image: Drawable, factor: number): Promise<HTMLCanvasElement> {
    const { width, height } = image;
    const copy = createCanvas(image);
    const ctx = copy.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(0, 0, width, height).data;
    copy.width = copy.height = 0;
    const out = createCanvas({ width: width * factor, height: height * factor });
    const size = { outWidth: out.width, outHeight: out.height };
    const big = await this.pixels.resample({ width, height, data, ...size });
    out.getContext('2d')!.putImageData(new ImageData(big, out.width, out.height), 0, 0);
    return out;
  }

  /** Ajustes que realmente se ven: si no se pudo borrar el fondo, queda apagado. */
  effective(photo: EditorPhoto): PhotoSettings {
    return photo.bgStatus === 'error' && photo.settings.removeBg
      ? { ...photo.settings, removeBg: false }
      : photo.settings;
  }

  /**
   * Con `preview`, la mejora se calcula en chico y se guarda para el próximo
   * dibujo. `grow` es cuánto se va a agrandar la foto.
   */
  layers(
    photo: EditorPhoto,
    logo: Drawable | null,
    preview = false,
    grow = 1,
  ): CompositionLayers {
    const settings = this.effective(photo);
    const result = settings.removeBg ? this.cutoutResult(photo) : null;
    let image: Drawable = result ?? this.sourceOf(photo);
    const shadow =
      result && settings.shadow
        ? this.looks.shadow(result, photo.revision, settings.shadow)
        : null;
    /** Lienzos armados solo para exportar. */
    const temporary: HTMLCanvasElement[] = [];
    if (settings.enhance) {
      if (preview) image = this.looks.preview(image, photo.revision, settings.enhance);
      else temporary.push((image = enhanceImage(image, settings.enhance)));
    }
    const size = outputSize(photo.source, settings.crop);
    const box = { width: size.width * grow, height: size.height * grow };
    const extras: ProductLayer[] = [];
    let mainAt = 0;
    for (const [index, item] of settings.extras.entries()) {
      const layer = this.partLayer(item, settings, box, preview, temporary);
      if (!layer) continue;
      extras.push(layer);
      if (index < settings.mainAt) mainAt++;
    }
    return {
      photo: image,
      cutout: !!result,
      settings,
      logo,
      shadow,
      extras,
      mainAt,
      ...(temporary.length
        ? { release: () => temporary.forEach((canvas) => (canvas.width = canvas.height = 0)) }
        : {}),
    };
  }

  /** `null` mientras el producto no tenga qué mostrar. */
  private partLayer(
    item: ExtraItem,
    settings: PhotoSettings,
    box: { width: number; height: number },
    preview: boolean,
    temporary: HTMLCanvasElement[],
  ): ProductLayer | null {
    const part = this.parts.get(item.id);
    if (!part) return null;
    const full = item.keepBg ? part.source : this.cutoutResult(part);
    if (!full) return null;
    const bounds = item.keepBg ? WHOLE : this.looks.bounds(full, part.revision);
    const shadow =
      settings.shadow && !item.keepBg
        ? this.looks.shadow(full, part.revision, settings.shadow)
        : null;
    let image: Drawable;
    if (preview) {
      image = this.looks.small(full, part.revision);
      if (settings.enhance) image = this.looks.preview(image, part.revision, settings.enhance);
    } else {
      image = full;
      if (settings.enhance) {
        // Se mejora al tamaño en que va a quedar, no a la medida de su foto.
        const drawn = productRect(box, full, bounds, item);
        const factor = Math.min(1, drawn.width / (bounds.width * full.width));
        const sized = createCanvas({ width: full.width * factor, height: full.height * factor });
        sized.getContext('2d')!.drawImage(full, 0, 0, sized.width, sized.height);
        image = enhanceImage(sized, settings.enhance);
        sized.width = sized.height = 0;
        temporary.push(image as HTMLCanvasElement);
      }
    }
    return { id: item.id, image, bounds, x: item.x, y: item.y, size: item.size, shadow };
  }

  /**
   * Prepara un producto para sumar; lo pone en la foto el `update` que sigue.
   * Con `cutout` ya viene recortado de otra foto abierta.
   */
  addPart(name: string, source: ImageBitmap, cutout: HTMLCanvasElement | null = null): EditorPhoto {
    const part = newPhoto(`part-${++partId}`, name, source, DEFAULT_SETTINGS);
    if (cutout) {
      part.cutout = cutout;
      part.bgStatus = 'done';
    }
    this.parts.set(part.id, part);
    void this.ensureCutout(part);
    return part;
  }

  /**
   * Suma a la foto activa un producto ya preparado con `addPart` y lo acomoda.
   * Sumar y acomodar son un solo paso de deshacer.
   */
  addProduct(part: EditorPhoto): void {
    const photo = this.active;
    if (!photo) return;
    const settings = this.effective(photo);
    const box = outputSize(photo.source, settings.crop);
    const done = this.cutoutResult(part);
    const item: ExtraItem = {
      id: part.id,
      keepBg: false,
      ...placeBeside(
        box,
        this.mainRect(photo, box),
        done ? this.looks.bounds(done, part.revision) : WHOLE,
        part.source,
        settings.extras.length,
      ),
    };
    this.remember();
    this.lastTag = null;
    this.showOriginal = false;
    // Una foto conjunta necesita el principal recortado.
    this.amend(photo, { extras: [...photo.settings.extras, item], removeBg: true });
    this.arranging.set(photo.id, photo.settings.manual ? item : null);
    this.resetFailed([photo]);
    void this.ensureCutout(photo);
    this.settleArrange();
    this.emit();
  }

  /** «Acomodar»: deja todos en fila aunque se hayan movido. */
  arrange(): void {
    const photo = this.active;
    if (!photo?.settings.extras.length) return;
    const before = photo.settings;
    this.remember();
    this.lastTag = null;
    this.showOriginal = false;
    this.amend(photo, { removeBg: true, manual: false });
    this.arranging.set(photo.id, null);
    this.resetFailed([photo]);
    void this.ensureCutout(photo);
    this.settleArrange();
    // Si ya estaba así, no queda un paso de deshacer que no haga nada.
    if (!this.arranging.has(photo.id) && sameSettings(before, photo.settings)) {
      this.history.pop();
    }
    this.emit();
  }

  /**
   * Una plantilla rearma la composición: con productos sumados se acomodan todos,
   * aunque se hayan movido. Plantilla y acomodar son un solo paso.
   */
  applyTemplate(patch: Partial<PhotoSettings>): void {
    this.recompose(() => patch, true);
  }

  /**
   * «Recortar para». Con productos sumados se reacomodan; si se movieron a mano
   * quedan donde están, sin salirse de la medida nueva.
   */
  setCrop(crop: CropId): void {
    this.recompose(
      ({ extras, manual }) =>
        extras.length && manual ? { crop } : { crop, offsetX: 0, offsetY: 0 },
      false,
    );
  }

  private recompose(
    change: (own: PhotoSettings) => Partial<PhotoSettings>,
    always: boolean,
  ): void {
    const active = this.active;
    if (!active) return;
    const source = active.settings;
    const targets = this.targets();
    const before = targets.map((photo) => photo.settings);
    this.remember();
    this.lastTag = null;
    this.showOriginal = false;
    if (change(source).removeBg) this.resetFailed();
    for (const photo of targets) {
      const own = photo.settings;
      const patch = change(own);
      const base = photo === active ? own : keepExtras({ ...source, ...patch }, own);
      photo.settings = { ...base, ...patch };
      this.arranging.delete(photo.id);
      if (photo.settings.extras.length && (always || !photo.settings.manual)) {
        this.arranging.set(photo.id, null);
      }
    }
    if (targets.every((photo, i) => sameSettings(before[i], photo.settings))) {
      this.history.pop();
      this.arranging.clear();
    } else {
      this.startRemovals();
      this.settleArrange();
      for (const photo of targets) {
        if (!this.arranging.has(photo.id)) this.keepInside(photo);
      }
      this.collectParts();
    }
    this.emit();
  }

  /** La foto activa como quedaría con esos cambios, sin tocarla (miniaturas). */
  previewLayers(patch: Partial<PhotoSettings>, logo: Drawable | null): CompositionLayers {
    const active = this.active!;
    const copy: EditorPhoto = { ...active, settings: { ...active.settings, ...patch } };
    if (copy.settings.extras.length && copy.bgStatus === 'done') this.place(copy, null);
    return this.layers(copy, logo, true);
  }

  /** Achica o corre lo que haya quedado fuera de la imagen. */
  private keepInside(photo: EditorPhoto): void {
    const settings = photo.settings;
    if (!settings.extras.length) return;
    const box = outputSize(photo.source, settings.crop);
    const inside = (rect: Rect): Rect | null => {
      const fit = Math.min(1, box.width / rect.width, box.height / rect.height);
      const width = rect.width * fit;
      const height = rect.height * fit;
      const clamp = (value: number, limit: number) => Math.max(0, Math.min(limit, value));
      const x = clamp(rect.x + (rect.width - width) / 2, box.width - width);
      const y = clamp(rect.y + (rect.height - height) / 2, box.height - height);
      const same = fit === 1 && Math.abs(x - rect.x) < 0.5 && Math.abs(y - rect.y) < 0.5;
      return same ? null : { x, y, width, height };
    };
    const extras = settings.extras.map((item) => {
      const part = this.parts.get(item.id);
      if (!part) return item;
      const cut = item.keepBg ? null : this.cutoutResult(part);
      const bounds = cut ? this.looks.bounds(cut, part.revision) : WHOLE;
      const moved = inside(productRect(box, cut ?? part.source, bounds, item));
      return moved ? { ...item, ...itemAt(box, moved) } : item;
    });
    if (extras.some((item, i) => item !== settings.extras[i])) this.amend(photo, { extras });
    const cut = this.effective(photo).removeBg ? this.cutoutResult(photo) : null;
    const moved = cut && inside(this.mainRect(photo, box));
    if (cut && moved) {
      const bounds = this.looks.bounds(cut, photo.revision);
      this.amend(photo, mainPlacement(box, photo.source, bounds, moved));
    }
  }

  /** Cambia una foto sin sumar un paso de deshacer. */
  private amend(photo: EditorPhoto, patch: Partial<PhotoSettings>): void {
    photo.settings = { ...photo.settings, ...patch };
  }

  /** Acomoda las fotos que ya tienen todos sus recortes. */
  private settleArrange(): void {
    for (const [id, only] of this.arranging) {
      const photo = this.photos.find((item) => item.id === id);
      const settings = photo?.settings;
      const moved = only ? !settings?.extras.includes(only) : settings?.manual;
      if (!photo || !settings?.removeBg || !settings.extras.length || moved) {
        this.arranging.delete(id);
        continue;
      }
      const parts = settings.extras.map((item) => ({ item, part: this.parts.get(item.id) }));
      const pending = (part: EditorPhoto) =>
        part.bgStatus === 'idle' || part.bgStatus === 'working';
      if (pending(photo) || parts.some(({ item, part }) => part && !item.keepBg && pending(part))) {
        continue;
      }
      this.arranging.delete(id);
      if (photo.bgStatus === 'done') this.place(photo, only);
    }
  }

  private place(photo: EditorPhoto, only: ExtraItem | null): void {
    const settings = photo.settings;
    const box = outputSize(photo.source, settings.crop);
    const taken = settings.texts.map((text) => textBox(box, text, settings.crop));
    // El logo arriba o abajo también ocupa lugar (el de la marca es casi cuadrado).
    if (settings.logo && (settings.logo.position < 3 || settings.logo.position > 5)) {
      const mark = settings.logo.image ?? { width: 1, height: 1 };
      const at = logoRect(box, mark, settings.logo, !!settings.frame, settings.crop);
      taken.push({ x: 0, y: at.y / box.height, width: 0, height: at.height / box.height });
    }
    const band = freeBand(taken);
    const shown = settings.extras.flatMap((item) => {
      const part = this.parts.get(item.id);
      const image = part && (item.keepBg ? part.source : this.cutoutResult(part));
      if (!part || !image) return [];
      const bounds = item.keepBg ? WHOLE : this.looks.bounds(image, part.revision);
      return [{ item, image, bounds }];
    });
    const cut = this.cutoutResult(photo)!;
    const main = this.looks.bounds(cut, photo.revision);
    const next = new Map<string, ExtraItem>();

    if (only) {
      const target = shown.find(({ item }) => item === only);
      if (!target) return;
      const others = [
        this.mainRect(photo, box),
        ...shown
          .filter((other) => other !== target)
          .map(({ item, image, bounds }) => productRect(box, image, bounds, item)),
      ];
      const { image, bounds } = target;
      const aspect = (bounds.width * image.width) / (bounds.height * image.height);
      next.set(only.id, { ...only, ...itemAt(box, freeSpot(box, aspect, others, band)) });
    } else {
      // El principal queda al medio: los sumados se alternan derecha e izquierda.
      const order: (number | null)[] = [null];
      shown.forEach((_, i) => (i % 2 ? order.unshift(i) : order.push(i)));
      const rects = arrangeRow(
        box,
        order.map((index) => {
          const { image, bounds } = index === null ? { image: cut, bounds: main } : shown[index];
          return (bounds.width * image.width) / (bounds.height * image.height);
        }),
        band,
      );
      for (const [at, index] of order.entries()) {
        if (index === null) continue;
        const { item } = shown[index];
        next.set(item.id, { ...item, ...itemAt(box, rects[at]) });
      }
      this.amend(photo, mainPlacement(box, photo.source, main, rects[order.indexOf(null)]));
    }
    this.amend(photo, {
      extras: photo.settings.extras.map((item) => next.get(item.id) ?? item),
    });
  }

  /** Lo que se ve del producto principal, en píxeles de la caja. */
  private mainRect(photo: EditorPhoto, box: Size): Rect {
    const settings = this.effective(photo);
    const cut = settings.removeBg ? this.cutoutResult(photo) : null;
    const rect = photoRect(box, photo.source, settings, !!cut);
    const bounds = cut ? this.looks.bounds(cut, photo.revision) : WHOLE;
    return {
      x: rect.x + bounds.x * rect.width,
      y: rect.y + bounds.y * rect.height,
      width: bounds.width * rect.width,
      height: bounds.height * rect.height,
    };
  }

  retryPart(id: string): void {
    const part = this.parts.get(id);
    if (part?.bgStatus !== 'error') return;
    part.bgStatus = 'idle';
    part.bgError = '';
    this.jobs.delete(id);
    void this.ensureCutout(part);
  }

  /** Espera los recortes que pide la foto antes de exportarla. */
  async ensureReady(photo: EditorPhoto): Promise<void> {
    if (this.effective(photo).removeBg) {
      await this.ensureCutout(photo);
      if (photo.bgStatus === 'error') throw new Error(`${photo.name}: ${photo.bgError}`);
    }
    for (const item of this.effective(photo).extras) {
      const part = this.parts.get(item.id);
      if (!part || item.keepBg) continue;
      await this.ensureCutout(part);
      if (part.bgStatus === 'error') {
        throw new Error(`${part.name}: ${part.bgError} Usá «Usar con fondo» o quitalo.`);
      }
    }
  }

  add(name: string, source: ImageBitmap): EditorPhoto {
    const shared = this.applyAll ? this.active?.settings : undefined;
    const settings = shared ? keepExtras(shared, DEFAULT_SETTINGS) : DEFAULT_SETTINGS;
    const photo = newPhoto(`photo-${++photoId}`, name, source, settings);
    this.photos = [...this.photos, photo];
    this.activeId ??= photo.id;
    this.startRemovals();
    this.emit();
    return photo;
  }

  /** Imagen subida para fondo o marco: se libera junto con el editor. */
  own(asset: ImageBitmap): void {
    this.assets.add(asset);
  }

  remove(id: string): void {
    const index = this.photos.findIndex((photo) => photo.id === id);
    if (index < 0) return;
    const [photo] = this.photos.splice(index, 1);
    this.photos = [...this.photos];
    photo.source.close();
    release(photo);
    releaseHealed(photo);
    this.looks.release();
    if (this.stroking === photo) this.stroking = null;
    if (this.activeId === id) {
      this.activeId = (this.photos[index] ?? this.photos[index - 1])?.id ?? null;
    }
    this.lastTag = null;
    if (!this.photos.length) this.history = [];
    this.collectParts();
    this.emit();
  }

  select(id: string): void {
    if (id !== this.activeId) this.looks.release();
    this.fixId = null;
    this.activeId = id;
    this.showOriginal = false;
    this.lastTag = null;
    this.startRemovals();
    this.emit();
  }

  /** `tag` une cambios seguidos (un arrastre) en un solo paso de deshacer. */
  update(patch: Partial<PhotoSettings>, tag: string | null = null): void {
    const active = this.active;
    if (!active) return;
    const next: PhotoSettings = { ...active.settings, ...patch };
    this.showOriginal = false;
    if (patch.removeBg) this.resetFailed();
    if (sameSettings(next, active.settings)) {
      this.startRemovals();
      this.emit();
      return;
    }
    if (!tag || tag !== this.lastTag) this.remember();
    this.lastTag = tag;
    for (const photo of this.targets()) {
      photo.settings = photo === active ? next : keepExtras(next, photo.settings);
    }
    this.collectParts();
    this.startRemovals();
    this.emit();
  }

  setApplyAll(value: boolean): void {
    if (value === this.applyAll) return;
    this.remember();
    this.lastTag = null;
    this.applyAll = value;
    const settings = this.active?.settings;
    if (value && settings) {
      for (const photo of this.photos) photo.settings = keepExtras(settings, photo.settings);
      this.startRemovals();
    }
    this.emit();
  }

  undo(): void {
    const snapshot = this.history.pop();
    if (!snapshot) return;
    this.stroking = null;
    for (const photo of this.photos) {
      photo.settings = snapshot.settings.get(photo.id) ?? photo.settings;
      this.restoreStrokes(photo, snapshot.strokes.get(photo.id) ?? photo.strokes);
      this.setDetails(photo, snapshot.details.get(photo.id) ?? photo.details);
    }
    for (const part of this.parts.values()) {
      this.restoreStrokes(part, snapshot.strokes.get(part.id) ?? part.strokes);
    }
    this.applyAll = snapshot.applyAll;
    if (this.photos.some((photo) => photo.id === snapshot.activeId)) {
      this.activeId = snapshot.activeId;
    }
    this.lastTag = null;
    this.showOriginal = false;
    this.collectParts();
    this.startRemovals();
    this.emit();
  }

  markDelivered(photo: EditorPhoto): void {
    photo.delivered = this.effective(photo);
    photo.deliveredStrokes = this.visibleStrokes(photo);
    photo.deliveredDetails = photo.details;
  }

  /** Empieza un trazo sobre la foto que se corrige; todo el trazo es un paso. */
  beginStroke(mode: StrokeMode, radius: number, point: Point, smart = false): void {
    const photo = this.editing;
    if (!photo?.cutout) return;
    this.remember();
    this.lastTag = null;
    if (!photo.corrected) this.rebuild(photo);
    const stroke: Stroke = { mode, radius, points: [point], smart };
    photo.strokes = [...photo.strokes, stroke];
    this.stroking = photo;
    // El que sigue el borde necesita el recorrido entero: se aplica al soltar.
    if (!smart) paintStroke(photo.corrected!.getContext('2d')!, photo.source, stroke);
    this.emit();
  }

  extendStroke(points: readonly Point[]): void {
    const photo = this.stroking;
    const last = photo?.strokes.at(-1);
    if (!photo || !last) return;
    const stroke: Stroke = { ...last, points: [...last.points, ...points] };
    photo.strokes = [...photo.strokes.slice(0, -1), stroke];
    if (!stroke.smart) {
      paintStroke(
        photo.corrected!.getContext('2d')!,
        photo.source,
        stroke,
        last.points.length,
      );
      photo.revision++;
    }
    this.emit();
  }

  endStroke(): void {
    const photo = this.stroking;
    const stroke = photo?.strokes.at(-1);
    this.stroking = null;
    if (!photo || !stroke?.smart) return;
    paintStroke(photo.corrected!.getContext('2d')!, photo.source, stroke);
    photo.revision++;
    this.emit();
  }

  /** Descarta el trazo empezado, como si no hubiera pasado. */
  cancelStroke(): void {
    const photo = this.stroking;
    if (!photo) return;
    this.stroking = null;
    const before = this.history.pop()?.strokes.get(photo.id);
    this.restoreStrokes(photo, before ?? photo.strokes.slice(0, -1));
    this.emit();
  }

  /** Recupera o quita una pieza tocada de la foto activa; es un paso. */
  addPiece(mode: StrokeMode, point: Point, piece: PieceMask): void {
    const photo = this.editing;
    if (!photo?.cutout) return;
    this.remember();
    this.lastTag = null;
    if (!photo.corrected) this.rebuild(photo);
    const stroke: Stroke = { mode, radius: 0, points: [point], piece };
    photo.strokes = [...photo.strokes, stroke];
    paintStroke(photo.corrected!.getContext('2d')!, photo.source, stroke);
    photo.revision++;
    this.emit();
  }

  /** Tocar otra vez la última pieza la deja como estaba. */
  revertPiece(): void {
    const photo = this.editing;
    if (!photo?.strokes.at(-1)?.piece) return;
    this.remember();
    this.lastTag = null;
    this.restoreStrokes(photo, photo.strokes.slice(0, -1));
    this.emit();
  }

  /** Saca todas las correcciones de la foto activa. */
  resetCorrections(): void {
    const photo = this.editing;
    if (!photo?.strokes.length) return;
    this.remember();
    this.lastTag = null;
    this.stroking = null;
    this.restoreStrokes(photo, NO_STROKES);
    this.emit();
  }

  /** Quita el fondo una sola vez por foto; se procesan de a una. */
  ensureCutout(photo: EditorPhoto): Promise<void> {
    const pending = this.jobs.get(photo.id);
    if (pending) return pending;
    if (photo.bgStatus !== 'idle') return Promise.resolve();
    photo.bgStatus = 'working';
    const job = this.queue.then(() => this.removeBackground(photo));
    this.queue = job;
    this.jobs.set(photo.id, job);
    this.emit();
    return job;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.remover.release();
    for (const photo of [...this.photos, ...this.parts.values()]) {
      photo.source.close();
      release(photo);
      releaseHealed(photo);
    }
    this.pixels.release();
    this.parts.clear();
    for (const asset of this.assets) asset.close();
    this.looks.release();
    this.assets.clear();
    this.photos = [];
    this.history = [];
    this.activeId = null;
    this.changes.complete();
  }

  private async removeBackground(photo: EditorPhoto): Promise<void> {
    if (this.disposed || !(this.photos.includes(photo) || this.parts.has(photo.id))) return;
    try {
      photo.cutout = await this.remover.remove(photo.source, (progress) => {
        photo.bgProgress = progress;
        this.emit();
      });
      photo.bgStatus = 'done';
    } catch (error) {
      photo.bgStatus = 'error';
      photo.bgRetry =
        error instanceof BackgroundRemovalError && error.retryable;
      photo.bgError =
        error instanceof BackgroundRemovalError
          ? error.message
          : 'No se pudo borrar el fondo de esta foto.';
    }
    photo.bgProgress = null;
    this.settleArrange();
    this.emit();
  }

  /** Volver a pedir el borrado reintenta las fotos que fallaron sin red. */
  private resetFailed(photos = this.targets()): void {
    for (const photo of photos) {
      if (photo.bgStatus !== 'error' || !photo.bgRetry) continue;
      photo.bgStatus = 'idle';
      photo.bgError = '';
      this.jobs.delete(photo.id);
    }
  }

  private visibleStrokes(photo: EditorPhoto): readonly Stroke[] {
    const { removeBg, extras } = this.effective(photo);
    return [
      ...(removeBg ? photo.strokes : NO_STROKES),
      ...extras.flatMap((item) => this.parts.get(item.id)?.strokes ?? NO_STROKES),
    ];
  }

  /** Suelta los productos que ya no están en ninguna foto ni en «Deshacer». */
  private collectParts(): void {
    const used = new Set<string>();
    for (const photo of this.photos) {
      const states = [photo.settings, ...this.history.map((step) => step.settings.get(photo.id))];
      for (const settings of states) settings?.extras.forEach((item) => used.add(item.id));
    }
    for (const [id, part] of this.parts) {
      if (used.has(id)) continue;
      this.parts.delete(id);
      this.jobs.delete(id);
      part.source.close();
      release(part);
      if (part.cutout) part.cutout.width = part.cutout.height = 0;
      this.looks.release();
      if (this.fixId === id) this.fixId = null;
    }
  }

  private restoreStrokes(photo: EditorPhoto, strokes: readonly Stroke[]): void {
    if (sameStrokes(photo.strokes, strokes)) return;
    photo.strokes = strokes;
    if (strokes.length) this.rebuild(photo);
    else release(photo);
  }

  private rebuild(photo: EditorPhoto): void {
    if (!photo.corrected) {
      photo.corrected = createCanvas(photo.source);
    }
    applyStrokes(photo.corrected, photo.cutout!, photo.source, photo.strokes);
    photo.revision++;
  }

  private startRemovals(): void {
    for (const photo of this.photos) {
      if (photo.settings.removeBg) void this.ensureCutout(photo);
    }
  }

  private targets(): EditorPhoto[] {
    if (this.applyAll) return this.photos;
    return this.active ? [this.active] : [];
  }

  private remember(): void {
    this.history.push({
      settings: new Map(this.photos.map((photo) => [photo.id, photo.settings])),
      strokes: new Map(
        [...this.photos, ...this.parts.values()].map((photo) => [photo.id, photo.strokes]),
      ),
      details: new Map(this.photos.map((photo) => [photo.id, photo.details])),
      activeId: this.activeId,
      applyAll: this.applyAll,
    });
    if (this.history.length > MAX_HISTORY) this.history.shift();
  }

  private emit(): void {
    if (!this.disposed) this.changes.next();
  }
}
