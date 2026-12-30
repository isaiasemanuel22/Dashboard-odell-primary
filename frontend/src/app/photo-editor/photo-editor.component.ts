import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Subscription } from 'rxjs';
import { PhotoEditorSession } from './photo-editor.session';
import { firstValueFrom } from 'rxjs';
import { MediaUploadService } from '../core/services/media-upload.service';
import {
  PhotoBackground,
  PhotoBackgroundsService,
} from '../core/services/photo-backgrounds.service';
import { FormDialogService } from '../modals/form-dialog.service';
import { BackgroundMenuComponent } from './background-menu.component';
import {
  ReadyBackground,
  backgroundName,
  backgroundThumb,
} from './photo-backgrounds';
import { PhotoCorrectorComponent } from './photo-corrector.component';
import { WorkerTapSelector } from './tap-select/worker-tap-selector';
import { clampOffset, composePhoto, fitInside, outputSize } from './photo-composition.util';
import {
  ACCEPTED_IMAGES,
  backgroundFile,
  hasTransparency,
  loadBrandLogo,
  needsPng,
  openPhotoFile,
  openPhotoUrl,
  trimTransparent,
} from './photo-files.util';
import {
  CropId,
  DEFAULT_LOGO,
  DEFAULT_SETTINGS,
  FrameKind,
  LogoSize,
  MAX_SCALE,
  MIN_SCALE,
  PHOTO_SIZES,
  PhotoSettings,
  photoSize,
} from './photo-settings';

type UploadKind = 'background' | 'logo' | 'frame';

/** Imagen cargada que todavía no quedó en la galería. */
interface PendingSave {
  readonly key: string;
  readonly name: string;
  readonly file: File;
  /** Ya subida: reintentar no vuelve a subirla. */
  url: string;
}

export const SAVE_BACKGROUND_ERROR = 'Se aplicó, pero no se pudo guardar en la galería';
export const DELETE_BACKGROUND_MESSAGE =
  'Se quita para todo el equipo. Las fotos ya guardadas no cambian';

let localBackground = 0;

/** Editor de una foto. El estado vive en la sesión, que la arma cada pantalla. */
@Component({
  selector: 'db-photo-editor',
  standalone: true,
  imports: [NgTemplateOutlet, PhotoCorrectorComponent, BackgroundMenuComponent],
  templateUrl: './photo-editor.component.html',
  styleUrl: './photo-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoEditorComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly selector = inject(WorkerTapSelector);
  private readonly gallery = inject(PhotoBackgroundsService);
  private readonly uploads = inject(MediaUploadService);
  private readonly dialogs = inject(FormDialogService);

  @Input({ required: true }) session!: PhotoEditorSession;
  /** `form`: metido en un formulario, en una columna y con las acciones al pie. */
  @Input() variant: 'tool' | 'form' = 'tool';
  /** Solo `form`: texto de la barra de arriba y nota del pie. */
  @Input() heading = '';
  @Input() note = '';
  @Output() closeRequested = new EventEmitter<void>();

  @ViewChild('area') private area?: ElementRef<HTMLElement>;
  @ViewChild('canvas') private canvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('picker') private picker?: ElementRef<HTMLInputElement>;
  @ViewChild('cropWrap') private cropWrap?: ElementRef<HTMLElement>;
  @ViewChild('bgWrap') private bgWrap?: ElementRef<HTMLElement>;
  @ViewChild(BackgroundMenuComponent, { read: ElementRef })
  set backgroundMenu(menu: ElementRef<HTMLElement> | undefined) {
    // Recién abierto y ya dibujado: que se vea entero sobre el pie fijo.
    if (menu) requestAnimationFrame(() => menu.nativeElement.scrollIntoView({ block: 'nearest' }));
  }

  readonly accept = ACCEPTED_IMAGES;
  readonly sizes = PHOTO_SIZES;
  readonly minScale = MIN_SCALE;
  readonly maxScale = MAX_SCALE;
  readonly logoSizes: { size: LogoSize; label: string }[] = [
    { size: 's', label: 'Chico' },
    { size: 'm', label: 'Mediano' },
    { size: 'l', label: 'Grande' },
  ];
  readonly logoSpots = [
    'Arriba a la izquierda',
    'Arriba al centro',
    'Arriba a la derecha',
    'Al medio a la izquierda',
    'Al centro',
    'Al medio a la derecha',
    'Abajo a la izquierda',
    'Abajo al centro',
    'Abajo a la derecha',
  ];

  /** Desplegable abierto: nunca hay dos a la vez. */
  menu: 'crop' | 'background' | null = null;
  uploadError = '';
  /** Aviso mientras se abre un fondo de la galería. */
  openingBackground = false;
  failedSave: PendingSave | null = null;
  savingBackground = false;
  /** Clave del fondo aplicado → id en la galería, cuando no coinciden. */
  private readonly savedKeys = new Map<string, string>();
  private readonly opened = new Map<string, ImageBitmap>();
  private picking = 0;
  private destroyed = false;
  /** Foto en modo corrección. */
  private fixingId: string | null = null;

  private logo: HTMLCanvasElement | null = null;
  private uploading: UploadKind = 'background';
  private drag: {
    pointerId: number;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    tag: string;
  } | null = null;
  private dragCount = 0;
  private frameRequest = 0;
  private observer?: ResizeObserver;
  private subscription?: Subscription;

  ngOnInit(): void {
    // Lo preparado para tocar piezas dura lo que dure el editor.
    this.selector.retain();
    this.subscription = this.session.changes.subscribe(() => {
      if (this.fixingId && !this.fixing) this.fixingId = null;
      this.refresh();
    });
    void loadBrandLogo().then((logo) => {
      this.logo = logo;
      this.refresh();
    });
  }

  ngAfterViewInit(): void {
    if (this.area && typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.scheduleDraw());
      this.observer.observe(this.area.nativeElement);
    }
    this.scheduleDraw();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.selector.release();
    this.subscription?.unsubscribe();
    this.observer?.disconnect();
    cancelAnimationFrame(this.frameRequest);
  }

  get photo() {
    return this.session.active;
  }

  /** Ajustes que se muestran: ninguno mientras se mira la original. */
  get view(): PhotoSettings {
    const photo = this.photo;
    return photo && !this.session.showOriginal
      ? this.session.effective(photo)
      : DEFAULT_SETTINGS;
  }

  get settings(): PhotoSettings {
    return this.photo ? this.session.effective(this.photo) : DEFAULT_SETTINGS;
  }

  /** Solo se corrige un fondo que ya se borró. */
  get canFix(): boolean {
    return this.settings.removeBg && this.photo?.bgStatus === 'done';
  }

  get fixing(): boolean {
    return this.canFix && this.fixingId === this.photo!.id;
  }

  startFixing(): void {
    if (!this.canFix) return;
    this.session.showOriginal = false;
    this.menu = null;
    this.fixingId = this.photo!.id;
    this.refresh();
  }

  stopFixing(): void {
    this.fixingId = null;
    this.refresh();
  }

  get forcePng(): boolean {
    return needsPng(this.settings);
  }

  get format(): 'jpg' | 'png' {
    return this.forcePng ? 'png' : this.session.format;
  }

  get nothingApplied(): boolean {
    const s = this.settings;
    return !s.removeBg && !s.background && !s.logo && !s.frame && s.crop === 'none';
  }

  get working(): string {
    const photo = this.photo;
    if (photo?.bgStatus !== 'working' || !photo.settings.removeBg) return '';
    const progress = photo.bgProgress;
    if (progress?.phase !== 'download') return 'Borrando el fondo…';
    const percent =
      progress.ratio == null ? '' : ` ${Math.floor(Math.min(1, progress.ratio) * 100)} %`;
    return `Preparando la herramienta…${percent}. Solo pasa la primera vez.`;
  }

  get cropName(): string {
    return photoSize(this.settings.crop).label;
  }

  get sizeText(): string {
    const photo = this.photo;
    if (!photo) return '';
    const { width, height } = outputSize(photo.source, this.view.crop);
    const original = this.view.crop === 'none' ? ', medida original' : '';
    return `${width} × ${height} px${original}`;
  }

  setFormat(format: 'jpg' | 'png'): void {
    this.session.format = format;
    this.refresh();
  }

  toggleOriginal(): void {
    this.session.showOriginal = !this.session.showOriginal;
    this.menu = null;
    this.refresh();
  }

  toggleRemoveBg(): void {
    this.session.update({ removeBg: !this.settings.removeBg });
  }

  toggleMenu(menu: 'crop' | 'background'): void {
    this.menu = this.menu === menu ? null : menu;
  }

  /** «Cambiar», en la lista de lo aplicado: abre el mismo desplegable. */
  openBackgroundMenu(event: Event): void {
    event.stopPropagation();
    this.menu = 'background';
    this.cdr.markForCheck();
  }

  get backgroundName(): string {
    const background = this.settings.background;
    return background ? backgroundName(background) : '';
  }

  get backgroundThumb(): string {
    const background = this.settings.background;
    return background ? backgroundThumb(background) : '';
  }

  get currentSavedBackground(): string | null {
    const key = this.settings.background?.key;
    return key ? (this.savedKeys.get(key) ?? key) : null;
  }

  pickReadyBackground({ value }: ReadyBackground): void {
    this.picking++;
    this.openingBackground = false;
    this.applyBackground(value);
  }

  /** La imagen se baja al elegirla; gana la última elegida. */
  async pickSavedBackground(item: PhotoBackground): Promise<void> {
    const turn = ++this.picking;
    const session = this.session;
    const target = session.activeId;
    this.menu = null;
    this.uploadError = '';
    let image = this.opened.get(item.id);
    if (!image) {
      this.openingBackground = true;
      this.refresh();
      try {
        image = await openPhotoUrl(item.url);
      } catch {
        if (turn !== this.picking) return;
        this.openingBackground = false;
        this.uploadError = 'No se pudo abrir ese fondo. Probá de nuevo.';
        this.refresh();
        return;
      }
      if (this.destroyed) {
        image.close();
        return;
      }
      session.own(image);
      this.opened.set(item.id, image);
    }
    if (turn !== this.picking) return;
    this.openingBackground = false;
    if (session.activeId === target) {
      this.applyBackground({ kind: 'image', image, name: item.name, key: item.id });
    }
    this.refresh();
  }

  clearBackground(): void {
    this.picking++;
    this.openingBackground = false;
    this.menu = null;
    this.session.update({ background: null });
    this.refresh();
  }

  async deleteBackground(item: PhotoBackground): Promise<void> {
    this.menu = null;
    this.refresh();
    const confirmed = await firstValueFrom(
      this.dialogs.openConfirm({
        title: 'Quitar de la galería',
        message: DELETE_BACKGROUND_MESSAGE,
        confirmLabel: 'Quitar',
        cancelLabel: 'Cancelar',
      }),
    );
    if (!confirmed) return;
    try {
      await firstValueFrom(this.gallery.delete(item.id));
    } catch {
      this.uploadError = 'No se pudo quitar el fondo de la galería. Probá de nuevo.';
      this.refresh();
    }
  }

  async retrySave(): Promise<void> {
    const pending = this.failedSave;
    if (pending) await this.saveBackground(pending);
  }

  private applyBackground(background: NonNullable<PhotoSettings['background']>): void {
    this.menu = null;
    this.session.update({ background, removeBg: true });
    this.refresh();
  }

  private async saveBackground(pending: PendingSave): Promise<void> {
    this.failedSave = null;
    this.savingBackground = true;
    this.refresh();
    try {
      pending.url ||= await firstValueFrom(this.uploads.uploadProductImage(pending.file));
      const saved = await firstValueFrom(this.gallery.create(pending.name, pending.url));
      this.savedKeys.set(pending.key, saved.id);
    } catch {
      this.failedSave = pending;
    }
    this.savingBackground = false;
    this.refresh();
  }

  /** La imagen elegida se aplica ya; la galería se guarda aparte. */
  private async loadBackground(file: File, image: ImageBitmap): Promise<void> {
    const key = `local-${++localBackground}`;
    const name = file.name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 60) || 'Fondo';
    this.picking++;
    this.session.own(image);
    this.applyBackground({ kind: 'image', image, name, key });
    try {
      const upload = await backgroundFile(name, image);
      await this.saveBackground({ key, name, file: upload, url: '' });
    } catch (error) {
      this.uploadError = (error as Error).message;
      this.refresh();
    }
  }

  toggleLogo(): void {
    this.session.update({ logo: this.settings.logo ? null : { ...DEFAULT_LOGO } });
  }

  toggleFrame(): void {
    this.session.update({ frame: this.settings.frame ? null : { kind: 'odell' } });
  }

  pickFrame(kind: FrameKind): void {
    if (kind === 'upload') this.openPicker('frame');
    else this.session.update({ frame: { kind } });
  }

  setLogo(patch: Partial<NonNullable<PhotoSettings['logo']>>): void {
    const logo = this.settings.logo;
    if (logo) this.session.update({ logo: { ...logo, ...patch } });
  }

  pickCrop(crop: CropId): void {
    this.menu = null;
    this.session.update({ crop, offsetX: 0, offsetY: 0 });
    this.refresh();
  }

  setScale(value: string): void {
    this.session.update({ scale: Number(value) }, 'scale');
  }

  center(): void {
    this.session.update({ scale: 100, offsetX: 0, offsetY: 0 });
  }

  openPicker(kind: UploadKind): void {
    this.uploading = kind;
    this.uploadError = '';
    const input = this.picker?.nativeElement;
    if (!input) return;
    input.accept = kind === 'frame' ? '.png,image/png' : ACCEPTED_IMAGES;
    input.click();
  }

  async onPicked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const kind = this.uploading;
    const session = this.session;
    try {
      const bitmap = await openPhotoFile(file);
      if (kind === 'logo') {
        const image = trimTransparent(bitmap);
        bitmap.close();
        this.setLogo({ image });
        return;
      }
      if (kind === 'background') {
        await this.loadBackground(file, bitmap);
        return;
      }
      if (kind === 'frame' && !hasTransparency(bitmap)) {
        bitmap.close();
        throw new Error('El marco tiene que ser un PNG con transparencia.');
      }
      session.own(bitmap);
      session.update({ frame: { kind: 'upload', image: bitmap } });
    } catch (error) {
      this.uploadError = (error as Error).message;
      this.refresh();
    }
  }

  onPointerDown(event: PointerEvent): void {
    if (this.session.showOriginal || !this.photo || event.button > 0) return;
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    const { offsetX, offsetY } = this.clamped(this.settings);
    this.drag = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offsetX,
      offsetY,
      tag: `drag-${++this.dragCount}`,
    };
  }

  onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    const canvas = this.canvas?.nativeElement;
    if (!drag || drag.pointerId !== event.pointerId || !canvas) return;
    const box = canvas.getBoundingClientRect();
    this.move(
      drag.offsetX + (event.clientX - drag.x) / box.width,
      drag.offsetY + (event.clientY - drag.y) / box.height,
      drag.tag,
    );
  }

  onPointerUp(): void {
    this.drag = null;
  }

  onKey(event: KeyboardEvent): void {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-0.02, 0],
      ArrowRight: [0.02, 0],
      ArrowUp: [0, -0.02],
      ArrowDown: [0, 0.02],
    };
    const step = steps[event.key];
    if (!step || !this.photo || this.session.showOriginal) return;
    event.preventDefault();
    const { offsetX, offsetY } = this.clamped(this.settings);
    this.move(offsetX + step[0], offsetY + step[1], 'keys');
  }

  /** Esc con un desplegable abierto lo cierra solo a él, no el diálogo. */
  @HostListener('keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.menu) return;
    event.preventDefault();
    event.stopPropagation();
    this.menu = null;
    this.cdr.markForCheck();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (!this.menu) return;
    const wrap = this.menu === 'crop' ? this.cropWrap : this.bgWrap;
    if (wrap?.nativeElement.contains(event.target as Node)) return;
    this.menu = null;
    this.cdr.markForCheck();
  }

  /** Dibuja la vista previa con la misma composición que la exportación. */
  draw(): void {
    const area = this.area?.nativeElement;
    const canvas = this.canvas?.nativeElement;
    const photo = this.photo;
    if (!area || !canvas || !photo || this.fixing) return;
    const view = this.view;
    const layers = this.session.showOriginal
      ? { photo: photo.source, cutout: false, settings: view, logo: null }
      : this.session.layers(photo, this.logo);
    const box = fitInside(outputSize(photo.source, view.crop), {
      width: Math.max(80, area.clientWidth - 16),
      height: Math.max(80, area.clientHeight - 16),
    });
    const ratio = window.devicePixelRatio || 1;
    canvas.style.width = `${Math.round(box.width)}px`;
    canvas.style.height = `${Math.round(box.height)}px`;
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    composePhoto(canvas.getContext('2d')!, canvas, layers);
  }

  private clamped(settings: PhotoSettings): { offsetX: number; offsetY: number } {
    const photo = this.photo!;
    const layers = this.session.layers(photo, null);
    return clampOffset(
      outputSize(photo.source, settings.crop),
      layers.photo,
      settings,
      layers.cutout,
    );
  }

  private move(offsetX: number, offsetY: number, tag: string): void {
    const next = this.clamped({ ...this.settings, offsetX, offsetY });
    this.session.update(next, tag);
  }

  private refresh(): void {
    this.cdr.markForCheck();
    this.scheduleDraw();
  }

  private scheduleDraw(): void {
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = requestAnimationFrame(() => this.draw());
  }
}
