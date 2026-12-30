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
import { PhotoCorrectorComponent } from './photo-corrector.component';
import { WorkerTapSelector } from './tap-select/worker-tap-selector';
import { clampOffset, composePhoto, fitInside, outputSize } from './photo-composition.util';
import {
  ACCEPTED_IMAGES,
  hasTransparency,
  loadBrandLogo,
  needsPng,
  openPhotoFile,
  trimTransparent,
} from './photo-files.util';
import {
  BackgroundKind,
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

/** Editor de una foto. El estado vive en la sesión, que la arma cada pantalla. */
@Component({
  selector: 'db-photo-editor',
  standalone: true,
  imports: [NgTemplateOutlet, PhotoCorrectorComponent],
  templateUrl: './photo-editor.component.html',
  styleUrl: './photo-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoEditorComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly selector = inject(WorkerTapSelector);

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

  readonly accept = ACCEPTED_IMAGES;
  readonly sizes = PHOTO_SIZES;
  readonly minScale = MIN_SCALE;
  readonly maxScale = MAX_SCALE;
  readonly backgrounds: { kind: BackgroundKind; label: string }[] = [
    { kind: 'white', label: 'Blanco' },
    { kind: 'sky', label: 'Celeste' },
    { kind: 'gray', label: 'Gris' },
    { kind: 'image', label: 'Subir imagen' },
  ];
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

  menuOpen = false;
  uploadError = '';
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
    this.menuOpen = false;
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
    this.menuOpen = false;
    this.refresh();
  }

  toggleRemoveBg(): void {
    this.session.update({ removeBg: !this.settings.removeBg });
  }

  toggleBackground(): void {
    if (this.settings.background) {
      this.session.update({ background: null });
    } else {
      this.session.update({ background: { kind: 'white' }, removeBg: true });
    }
  }

  toggleLogo(): void {
    this.session.update({ logo: this.settings.logo ? null : { ...DEFAULT_LOGO } });
  }

  toggleFrame(): void {
    this.session.update({ frame: this.settings.frame ? null : { kind: 'odell' } });
  }

  pickBackground(kind: BackgroundKind): void {
    if (kind === 'image') this.openPicker('background');
    else this.session.update({ background: { kind } });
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
    this.menuOpen = false;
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
      if (kind === 'frame' && !hasTransparency(bitmap)) {
        bitmap.close();
        throw new Error('El marco tiene que ser un PNG con transparencia.');
      }
      session.own(bitmap);
      session.update(
        kind === 'frame'
          ? { frame: { kind: 'upload', image: bitmap } }
          : { background: { kind: 'image', image: bitmap } },
      );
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

  /** Esc con el menú abierto cierra solo el menú, no el diálogo. */
  @HostListener('keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.menuOpen) return;
    event.preventDefault();
    event.stopPropagation();
    this.menuOpen = false;
    this.cdr.markForCheck();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (!this.menuOpen) return;
    if (this.cropWrap?.nativeElement.contains(event.target as Node)) return;
    this.menuOpen = false;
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
