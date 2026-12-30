/** Estado del editor: fotos, ajustes, deshacer y quitado de fondo. */
import { Subject } from 'rxjs';
import {
  BackgroundRemovalError,
  BackgroundRemovalProgress,
  BackgroundRemover,
} from './background-remover';
import { CompositionLayers, Drawable } from './photo-composition.util';
import {
  PieceMask,
  Point,
  Stroke,
  StrokeMode,
  applyStrokes,
  paintStroke,
} from './photo-corrections.util';
import { enhanceImage } from './photo-enhance.util';
import { createCanvas } from './photo-files.util';
import { PhotoLooks } from './photo-looks';
import { DEFAULT_SETTINGS, PhotoSettings, sameSettings } from './photo-settings';

const MAX_HISTORY = 30;
const NO_STROKES: readonly Stroke[] = [];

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
  /** Sube cada vez que se repinta `corrected`. */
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
  activeId: string | null;
  applyAll: boolean;
}

let photoId = 0;

function sameStrokes(a: readonly Stroke[], b: readonly Stroke[]): boolean {
  return a.length === b.length && a.every((stroke, i) => stroke === b[i]);
}

/** Libera la versión corregida. */
function release(photo: EditorPhoto): void {
  if (!photo.corrected) return;
  photo.corrected.width = 0;
  photo.corrected.height = 0;
  photo.corrected = null;
  photo.revision++;
}

export class PhotoEditorSession {
  readonly changes = new Subject<void>();

  photos: EditorPhoto[] = [];
  activeId: string | null = null;
  applyAll = false;
  format: 'jpg' | 'png' = 'jpg';
  showOriginal = false;

  private readonly looks = new PhotoLooks();
  private history: Snapshot[] = [];
  private lastTag: string | null = null;
  /** Foto del trazo que se está pintando. */
  private stroking: EditorPhoto | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly jobs = new Map<string, Promise<void>>();
  private readonly assets = new Set<ImageBitmap>();
  private disposed = false;

  constructor(private readonly remover: BackgroundRemover) {
    remover.retain();
  }

  get active(): EditorPhoto | null {
    return this.photos.find((photo) => photo.id === this.activeId) ?? null;
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  get hasUnsaved(): boolean {
    return this.photos.some((photo) => this.isDirty(photo));
  }

  isEdited(photo: EditorPhoto): boolean {
    return !sameSettings(this.effective(photo), DEFAULT_SETTINGS);
  }

  isDirty(photo: EditorPhoto): boolean {
    return (
      this.isEdited(photo) &&
      !(
        photo.delivered &&
        sameSettings(this.effective(photo), photo.delivered) &&
        sameStrokes(this.visibleStrokes(photo), photo.deliveredStrokes)
      )
    );
  }

  /** El recorte automático, con las correcciones si las hay. */
  cutoutResult(photo: EditorPhoto): HTMLCanvasElement | null {
    return photo.corrected ?? photo.cutout;
  }

  /** Ajustes que realmente se ven: si no se pudo borrar el fondo, queda apagado. */
  effective(photo: EditorPhoto): PhotoSettings {
    return photo.bgStatus === 'error' && photo.settings.removeBg
      ? { ...photo.settings, removeBg: false }
      : photo.settings;
  }

  /** Con `preview`, la mejora se calcula en chico y se guarda para el próximo dibujo. */
  layers(photo: EditorPhoto, logo: Drawable | null, preview = false): CompositionLayers {
    const settings = this.effective(photo);
    const result = settings.removeBg ? this.cutoutResult(photo) : null;
    const image = result ?? photo.source;
    const shadow =
      result && settings.shadow
        ? this.looks.shadow(result, photo.revision, settings.shadow)
        : null;
    const layers = { photo: image, cutout: !!result, settings, logo, shadow };
    if (!settings.enhance) return layers;
    if (preview) {
      return { ...layers, photo: this.looks.preview(image, photo.revision, settings.enhance) };
    }
    const full = enhanceImage(image, settings.enhance);
    return { ...layers, photo: full, release: () => (full.width = full.height = 0) };
  }

  add(name: string, source: ImageBitmap): EditorPhoto {
    const shared = this.applyAll ? this.active?.settings : undefined;
    const photo: EditorPhoto = {
      id: `photo-${++photoId}`,
      name,
      source,
      settings: shared ?? DEFAULT_SETTINGS,
      delivered: null,
      deliveredStrokes: NO_STROKES,
      strokes: NO_STROKES,
      corrected: null,
      revision: 0,
      cutout: null,
      bgStatus: 'idle',
      bgProgress: null,
      bgError: '',
      bgRetry: false,
    };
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
    this.looks.release();
    if (this.stroking === photo) this.stroking = null;
    if (this.activeId === id) {
      this.activeId = (this.photos[index] ?? this.photos[index - 1])?.id ?? null;
    }
    this.lastTag = null;
    if (!this.photos.length) this.history = [];
    this.emit();
  }

  select(id: string): void {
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
    for (const photo of this.targets()) photo.settings = next;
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
      for (const photo of this.photos) photo.settings = settings;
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
    }
    this.applyAll = snapshot.applyAll;
    if (this.photos.some((photo) => photo.id === snapshot.activeId)) {
      this.activeId = snapshot.activeId;
    }
    this.lastTag = null;
    this.showOriginal = false;
    this.startRemovals();
    this.emit();
  }

  markDelivered(photo: EditorPhoto): void {
    photo.delivered = this.effective(photo);
    photo.deliveredStrokes = this.visibleStrokes(photo);
  }

  /** Empieza un trazo sobre la foto activa; todo el trazo es un paso. */
  beginStroke(mode: StrokeMode, radius: number, point: Point, smart = false): void {
    const photo = this.active;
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
    const photo = this.active;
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
    const photo = this.active;
    if (!photo?.strokes.at(-1)?.piece) return;
    this.remember();
    this.lastTag = null;
    this.restoreStrokes(photo, photo.strokes.slice(0, -1));
    this.emit();
  }

  /** Saca todas las correcciones de la foto activa. */
  resetCorrections(): void {
    const photo = this.active;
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
    for (const photo of this.photos) {
      photo.source.close();
      release(photo);
    }
    for (const asset of this.assets) asset.close();
    this.looks.release();
    this.assets.clear();
    this.photos = [];
    this.history = [];
    this.activeId = null;
    this.changes.complete();
  }

  private async removeBackground(photo: EditorPhoto): Promise<void> {
    if (this.disposed || !this.photos.includes(photo)) return;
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
    this.emit();
  }

  /** Volver a pedir el borrado reintenta las fotos que fallaron sin red. */
  private resetFailed(): void {
    for (const photo of this.targets()) {
      if (photo.bgStatus !== 'error' || !photo.bgRetry) continue;
      photo.bgStatus = 'idle';
      photo.bgError = '';
      this.jobs.delete(photo.id);
    }
  }

  private visibleStrokes(photo: EditorPhoto): readonly Stroke[] {
    return this.effective(photo).removeBg ? photo.strokes : NO_STROKES;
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
      strokes: new Map(this.photos.map((photo) => [photo.id, photo.strokes])),
      activeId: this.activeId,
      applyAll: this.applyAll,
    });
    if (this.history.length > MAX_HISTORY) this.history.shift();
  }

  private emit(): void {
    if (!this.disposed) this.changes.next();
  }
}
