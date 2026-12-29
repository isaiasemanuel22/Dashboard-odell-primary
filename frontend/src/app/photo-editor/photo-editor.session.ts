/** Estado del editor: fotos, ajustes, deshacer y quitado de fondo. */
import { Subject } from 'rxjs';
import {
  BackgroundRemovalError,
  BackgroundRemovalProgress,
  BackgroundRemover,
} from './background-remover';
import { CompositionLayers, Drawable } from './photo-composition.util';
import { DEFAULT_SETTINGS, PhotoSettings, sameSettings } from './photo-settings';

const MAX_HISTORY = 30;

export interface EditorPhoto {
  readonly id: string;
  readonly name: string;
  readonly source: ImageBitmap;
  settings: PhotoSettings;
  /** Ajustes ya descargados o guardados. */
  delivered: PhotoSettings | null;
  cutout: HTMLCanvasElement | null;
  bgStatus: 'idle' | 'working' | 'done' | 'error';
  bgProgress: BackgroundRemovalProgress | null;
  bgError: string;
}

interface Snapshot {
  settings: Map<string, PhotoSettings>;
  activeId: string | null;
  applyAll: boolean;
}

let photoId = 0;

export class PhotoEditorSession {
  readonly changes = new Subject<void>();

  photos: EditorPhoto[] = [];
  activeId: string | null = null;
  applyAll = false;
  format: 'jpg' | 'png' = 'jpg';
  showOriginal = false;

  private history: Snapshot[] = [];
  private lastTag: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly jobs = new Map<string, Promise<void>>();
  private readonly assets = new Set<ImageBitmap>();
  private disposed = false;

  constructor(private readonly remover: BackgroundRemover) {}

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
      !(photo.delivered && sameSettings(this.effective(photo), photo.delivered))
    );
  }

  /** Ajustes que realmente se ven: si no se pudo borrar el fondo, queda apagado. */
  effective(photo: EditorPhoto): PhotoSettings {
    return photo.bgStatus === 'error' && photo.settings.removeBg
      ? { ...photo.settings, removeBg: false }
      : photo.settings;
  }

  layers(photo: EditorPhoto, logo: Drawable | null): CompositionLayers {
    const settings = this.effective(photo);
    const cutout = settings.removeBg && !!photo.cutout;
    return {
      photo: cutout ? photo.cutout! : photo.source,
      cutout,
      settings,
      logo,
    };
  }

  add(name: string, source: ImageBitmap): EditorPhoto {
    const shared = this.applyAll ? this.active?.settings : undefined;
    const photo: EditorPhoto = {
      id: `photo-${++photoId}`,
      name,
      source,
      settings: shared ?? DEFAULT_SETTINGS,
      delivered: null,
      cutout: null,
      bgStatus: 'idle',
      bgProgress: null,
      bgError: '',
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
    if (sameSettings(next, active.settings)) {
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
    for (const photo of this.photos) {
      photo.settings = snapshot.settings.get(photo.id) ?? photo.settings;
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
    for (const photo of this.photos) photo.source.close();
    for (const asset of this.assets) asset.close();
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
      photo.bgError =
        error instanceof BackgroundRemovalError
          ? error.message
          : 'No se pudo borrar el fondo de esta foto.';
    }
    photo.bgProgress = null;
    this.emit();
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
      activeId: this.activeId,
      applyAll: this.applyAll,
    });
    if (this.history.length > MAX_HISTORY) this.history.shift();
  }

  private emit(): void {
    if (!this.disposed) this.changes.next();
  }
}
