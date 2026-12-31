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
import { PhotoEraserComponent } from './photo-eraser.component';
import { UpscaleMenuComponent } from './upscale-menu.component';
import { UPSCALE_NOTE, UpscaleChoices, upscaleChoices, upscaledSize } from './photo-upscale.util';
import { EnhanceChange, EnhanceMenuComponent } from './enhance-menu.component';
import { TemplatesMenuComponent } from './templates-menu.component';
import { TextEdit, TextRowComponent } from './text-row.component';
import { PhotoTemplate, templatePatch } from './photo-templates';
import { PartChoice, PartsMenuComponent } from './parts-menu.component';
import { PartRowComponent, PartView } from './part-row.component';
import {
  imageRect,
  productRect,
  restack,
  stackOf,
} from './photo-products.util';
import { loadTextFonts, textBox } from './photo-text.util';
import { WorkerTapSelector } from './tap-select/worker-tap-selector';
import {
  CompositionLayers,
  ProductLayer,
  Rect,
  clampOffset,
  composePhoto,
  fitInside,
  outputSize,
  photoRect,
} from './photo-composition.util';
import {
  ACCEPTED_IMAGES,
  backgroundFile,
  hasTransparency,
  loadBrandLogo,
  needsPng,
  openPhotoFile,
  trimTransparent,
} from './photo-files.util';
import { PhotoUrlService } from './photo-url.service';
import {
  CropId,
  DEFAULT_LOGO,
  DEFAULT_SETTINGS,
  DEFAULT_SHADOW,
  EnhanceSettings,
  FrameKind,
  LogoSize,
  MAX_SCALE,
  MIN_SCALE,
  NO_ENHANCE,
  PHOTO_SIZES,
  PhotoSettings,
  ShadowSettings,
  ShadowStrength,
  ShadowType,
  TextItem,
  ExtraItem,
  MAX_EXTRAS,
  MAX_TEXTS,
  enhanceOrNull,
  newText,
  pendingMarkers,
  photoSize,
} from './photo-settings';

type UploadKind = 'background' | 'logo' | 'frame' | 'part';

/** Imagen cargada que todavía no quedó en la galería. */
interface PendingSave {
  readonly key: string;
  readonly name: string;
  readonly file: File;
  /** Ya subida: reintentar no vuelve a subirla. */
  url: string;
}

export const SAVE_BACKGROUND_ERROR = 'Se aplicó, pero no se pudo guardar en la galería';
export const REPLACE_TEXTS_MESSAGE =
  'La plantilla reemplaza los textos que escribiste. Podés volver con «Deshacer».';
export const DELETE_BACKGROUND_MESSAGE =
  'Se quita para todo el equipo. Las fotos ya guardadas no cambian';

let localBackground = 0;

const withoutExtension = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, '');

/** Editor de una foto. El estado vive en la sesión, que la arma cada pantalla. */
@Component({
  selector: 'db-photo-editor',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    PhotoCorrectorComponent,
    PhotoEraserComponent,
    UpscaleMenuComponent,
    BackgroundMenuComponent,
    EnhanceMenuComponent,
    TemplatesMenuComponent,
    TextRowComponent,
    PartsMenuComponent,
    PartRowComponent,
  ],
  templateUrl: './photo-editor.component.html',
  styleUrl: './photo-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoEditorComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly selector = inject(WorkerTapSelector);
  private readonly gallery = inject(PhotoBackgroundsService);
  private readonly uploads = inject(MediaUploadService);
  private readonly dialogs = inject(FormDialogService);
  private readonly photoUrls = inject(PhotoUrlService);

  @Input({ required: true }) session!: PhotoEditorSession;
  /** `form`: metido en un formulario, en una columna y con las acciones al pie. */
  @Input() variant: 'tool' | 'form' = 'tool';
  /** Solo `form`: texto de la barra de arriba y nota del pie. */
  @Input() heading = '';
  @Input() note = '';
  /** Solo `form`: las otras fotos del producto, para sumar. */
  @Input() listPhotos: (() => readonly PartChoice[]) | null = null;
  @Output() closeRequested = new EventEmitter<void>();

  @ViewChild('area') private area?: ElementRef<HTMLElement>;
  @ViewChild('canvas') private canvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('picker') private picker?: ElementRef<HTMLInputElement>;
  @ViewChild('cropWrap') private cropWrap?: ElementRef<HTMLElement>;
  @ViewChild('bgWrap') private bgWrap?: ElementRef<HTMLElement>;
  @ViewChild('enhanceWrap') private enhanceWrap?: ElementRef<HTMLElement>;
  @ViewChild('moreWrap') private moreWrap?: ElementRef<HTMLElement>;
  @ViewChild(PartsMenuComponent, { read: ElementRef })
  set partsMenu(menu: ElementRef<HTMLElement> | undefined) {
    this.place(menu);
  }
  @ViewChild(TemplatesMenuComponent, { read: ElementRef })
  set templatesMenu(menu: ElementRef<HTMLElement> | undefined) {
    this.place(menu);
  }
  @ViewChild(BackgroundMenuComponent, { read: ElementRef })
  set backgroundMenu(menu: ElementRef<HTMLElement> | undefined) {
    this.reveal(menu);
  }
  @ViewChild(EnhanceMenuComponent, { read: ElementRef })
  set enhanceMenu(menu: ElementRef<HTMLElement> | undefined) {
    this.place(menu);
  }

  @ViewChild(UpscaleMenuComponent, { read: ElementRef })
  set upscaleMenu(menu: ElementRef<HTMLElement> | undefined) {
    this.place(menu);
  }

  private place(menu: ElementRef<HTMLElement> | undefined): void {
    if (!menu) return;
    // Si no entra hacia la derecha del botón, se abre hacia la izquierda.
    const element = menu.nativeElement;
    requestAnimationFrame(() => {
      const edge = this.host.nativeElement.getBoundingClientRect().right;
      element.classList.toggle('flip', element.getBoundingClientRect().right > edge);
    });
    // En el celular se lleva arriba para ver la foto mientras se ajusta.
    this.reveal(menu, window.matchMedia('(max-width: 768px)').matches ? 'start' : 'nearest');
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
  readonly shadowTypes: { type: ShadowType; label: string }[] = [
    { type: 'contact', label: 'Apoyado' },
    { type: 'float', label: 'Flotando' },
  ];
  readonly shadowStrengths: { strength: ShadowStrength; label: string }[] = [
    { strength: 'soft', label: 'Suave' },
    { strength: 'medium', label: 'Media' },
    { strength: 'strong', label: 'Fuerte' },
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
  menu: 'crop' | 'background' | 'enhance' | 'more' | 'templates' | 'parts' | 'upscale' | null = null;
  readonly upscaleNote = UPSCALE_NOTE;
  /** «Borrar un detalle» abierto. */
  private erasingId: string | null = null;
  readonly maxExtras = MAX_EXTRAS;
  choices: readonly PartChoice[] = [];
  openingPart = false;
  private readonly partThumbs = new Map<string, { key: string; url: string }>();
  readonly maxTexts = MAX_TEXTS;
  /** Texto elegido sobre la foto. */
  selectedId: string | null = null;
  /**
   * Se está editando desde una fila: la foto queda fija arriba. No cambia al
   * tocar sobre la foto, para que no se achique bajo el dedo.
   */
  private pinned = false;
  private typing = 0;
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

  logo: HTMLCanvasElement | null = null;
  private uploading: UploadKind = 'background';
  private drag: {
    /** Texto o producto sumado que se arrastra; sin ellos se mueve la foto. */
    text: string | null;
    part: string | null;
    pointerId: number;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    tag: string;
  } | null = null;
  private dragCount = 0;
  private adjustCount = 0;
  private frameRequest = 0;
  private observer?: ResizeObserver;
  private subscription?: Subscription;

  ngOnInit(): void {
    // Lo preparado para tocar piezas dura lo que dure el editor.
    this.selector.retain();
    this.subscription = this.session.changes.subscribe(() => {
      if (this.fixingId && !this.fixing) this.fixingId = this.session.fixId = null;
      this.refresh();
    });
    void loadTextFonts().then(() => this.refresh());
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

  get erasing(): boolean {
    return !!this.erasingId && this.photo?.id === this.erasingId;
  }

  startErasing(): void {
    if (!this.photo) return;
    this.stopFixing();
    this.session.showOriginal = false;
    this.menu = null;
    this.selectedId = null;
    this.erasingId = this.photo.id;
    this.refresh();
  }

  stopErasing(): void {
    this.erasingId = null;
    this.refresh();
  }

  removeDetails(): void {
    this.session.resetDetails();
  }

  get upscaleOptions(): UpscaleChoices {
    const photo = this.photo!;
    const settings = this.settings;
    const cut = settings.removeBg && !!this.session.cutoutResult(photo);
    return upscaleChoices(photo.source, settings, cut);
  }

  setUpscale(upscale: PhotoSettings['upscale']): void {
    this.menu = null;
    this.session.update({ upscale });
  }

  openUpscale(event: Event): void {
    event.stopPropagation();
    this.menu = 'upscale';
    this.cdr.markForCheck();
  }

  get fixing(): boolean {
    if (!this.fixingId || !this.photo) return false;
    if (this.fixingId === this.photo.id) return this.canFix;
    const item = this.settings.extras.find((extra) => extra.id === this.fixingId);
    return !!item && !item.keepBg && this.session.part(item.id)?.bgStatus === 'done';
  }

  /** Sin `part` se corrige la foto; con él, ese producto sumado. */
  startFixing(part: string | null = null): void {
    if (!part && !this.canFix) return;
    this.erasingId = null;
    this.session.showOriginal = false;
    this.menu = null;
    this.fixingId = part ?? this.photo!.id;
    this.session.fixId = part;
    this.refresh();
  }

  stopFixing(): void {
    this.fixingId = this.session.fixId = null;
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
    return (
      !s.removeBg &&
      !s.background &&
      !s.logo &&
      !s.frame &&
      !s.shadow &&
      !s.enhance &&
      !s.texts.length &&
      !s.extras.length &&
      s.upscale === 1 &&
      !this.photo?.details.length &&
      s.crop === 'none'
    );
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
    const { width, height } = upscaledSize(photo.source, this.view);
    const grown = width > outputSize(photo.source, this.view.crop).width;
    const original = this.view.crop === 'none' ? (grown ? ', agrandada' : ', medida original') : '';
    return `${width} × ${height} px${original}`;
  }

  setFormat(format: 'jpg' | 'png'): void {
    this.session.format = format;
    this.refresh();
  }

  toggleOriginal(): void {
    this.erasingId = null;
    this.session.showOriginal = !this.session.showOriginal;
    this.menu = null;
    this.refresh();
  }

  toggleRemoveBg(): void {
    this.session.update({ removeBg: !this.settings.removeBg });
  }

  toggleMenu(menu: 'crop' | 'background' | 'enhance' | 'more'): void {
    const inside = ['templates', 'parts', 'upscale'].includes(this.menu ?? '');
    const open = this.menu === menu || (menu === 'more' && inside);
    this.menu = open ? null : menu;
  }

  openParts(event: Event): void {
    event.stopPropagation();
    this.choices = this.listPhotos
      ? this.listPhotos()
      : this.session.photos
          .filter((photo) => photo !== this.photo)
          .map((photo) => ({
            key: photo.id,
            name: photo.name,
            thumb: this.thumbOf(photo.id, photo.source, 0),
          }));
    this.menu = 'parts';
    this.cdr.markForCheck();
  }

  openPartFile(): void {
    this.menu = null;
    this.openPicker('part');
  }

  /** Otra foto abierta llega con su recorte; una del producto se baja primero. */
  async pickPart(choice: PartChoice): Promise<void> {
    this.menu = null;
    await this.openPart(async () => {
      if (choice.source !== undefined) {
        const bitmap =
          typeof choice.source === 'string'
            ? await this.photoUrls.open(choice.source)
            : await openPhotoFile(choice.source);
        return { name: choice.name, bitmap, cutout: null };
      }
      const other = this.session.photos.find((photo) => photo.id === choice.key);
      if (!other) throw new Error('Esa foto ya no está.');
      const done = this.session.cutoutResult(other);
      let cutout: HTMLCanvasElement | null = null;
      if (done) {
        cutout = document.createElement('canvas');
        cutout.width = done.width;
        cutout.height = done.height;
        cutout.getContext('2d')!.drawImage(done, 0, 0);
      }
      return {
        name: withoutExtension(other.name),
        bitmap: await createImageBitmap(other.source),
        cutout,
      };
    });
  }

  get parts(): PartView[] {
    const stack = stackOf(this.settings);
    const rows: PartView[] = [];
    // De adelante hacia atrás, como se ven.
    for (let at = stack.length - 1; at >= 0; at--) {
      const item = stack[at];
      const part = item && this.session.part(item.id);
      if (!item || !part) continue;
      const image = this.session.cutoutResult(part) ?? part.source;
      const percent = part.bgProgress?.ratio;
      rows.push({
        id: item.id,
        name: part.name,
        thumb: this.thumbOf(item.id, image, part.revision),
        size: item.size,
        keepBg: item.keepBg,
        status: part.bgStatus === 'done' || part.bgStatus === 'error' ? part.bgStatus : 'working',
        progress:
          part.bgProgress?.phase === 'download' && percent != null
            ? `Preparando la herramienta… ${Math.floor(Math.min(1, percent) * 100)} %`
            : 'Borrando el fondo…',
        error: part.bgError,
        retry: part.bgRetry,
        canForward: at < stack.length - 1,
        canBack: at > 0,
      });
    }
    return rows;
  }

  resizePart(id: string, size: number): void {
    this.changePart(id, { size }, `part-size-${id}-${this.typing}`);
  }

  arrange(): void {
    this.session.arrange();
  }

  movePart(id: string, step: 1 | -1): void {
    this.session.update(restack(this.settings, id, step));
  }

  keepPartBackground(id: string): void {
    this.changePart(id, { keepBg: true }, null);
  }

  retryPart(id: string): void {
    this.session.retryPart(id);
  }

  removePart(id: string): void {
    const at = this.settings.extras.findIndex((item) => item.id === id);
    if (at < 0) return;
    if (this.selectedId === id) this.selectedId = null;
    this.session.update({
      extras: this.settings.extras.filter((item) => item.id !== id),
      mainAt: this.settings.mainAt - (at < this.settings.mainAt ? 1 : 0),
    });
  }

  private async openPart(
    load: () => Promise<{ name: string; bitmap: ImageBitmap; cutout: HTMLCanvasElement | null }>,
  ): Promise<void> {
    const session = this.session;
    const target = session.activeId;
    this.uploadError = '';
    this.openingPart = true;
    this.refresh();
    try {
      const { name, bitmap, cutout } = await load();
      // Si mientras tanto se cerró o se cambió de foto, no se suma a otra.
      if (this.destroyed || session.activeId !== target || !this.photo) bitmap.close();
      else this.addPart(name, bitmap, cutout);
    } catch (error) {
      this.uploadError = (error as Error).message;
    }
    this.openingPart = false;
    this.refresh();
  }

  private addPart(name: string, bitmap: ImageBitmap, cutout: HTMLCanvasElement | null): void {
    if (this.settings.extras.length >= MAX_EXTRAS) {
      bitmap.close();
      return;
    }
    const part = this.session.addPart(name, bitmap, cutout);
    this.session.addProduct(part);
    this.selectedId = part.id;
  }

  private thumbOf(id: string, image: ImageBitmap | HTMLCanvasElement, revision: number): string {
    const key = `${image.width}x${image.height}:${revision}:${image instanceof HTMLCanvasElement}`;
    const known = this.partThumbs.get(id);
    if (known?.key === key) return known.url;
    const canvas = document.createElement('canvas');
    const factor = 96 / Math.max(image.width, image.height, 1);
    canvas.width = Math.max(1, Math.round(image.width * factor));
    canvas.height = Math.max(1, Math.round(image.height * factor));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/png');
    this.partThumbs.set(id, { key, url });
    return url;
  }

  private changePart(id: string, patch: Partial<ExtraItem>, tag: string | null): void {
    const extras = this.settings.extras.map((item) =>
      item.id === id ? { ...item, ...patch } : item,
    );
    const moved = patch.x !== undefined || patch.size !== undefined;
    this.session.update({ extras, ...(moved ? { manual: true } : {}) }, tag);
  }

  private movePartTo(id: string, x: number, y: number, tag: string): void {
    const inside = (value: number) => Math.max(0, Math.min(1, value));
    this.changePart(id, { x: inside(x), y: inside(y) }, tag);
  }

  private get selectedPart(): ExtraItem | null {
    return this.view.extras.find((item) => item.id === this.selectedId) ?? null;
  }

  openTemplates(event: Event): void {
    // El botón desaparece al abrir: el clic no tiene que contar como de afuera.
    event.stopPropagation();
    this.menu = 'templates';
    this.cdr.markForCheck();
  }

  /** El recorte de la foto en curso, para las miniaturas. */
  get cutoutNow() {
    const photo = this.photo;
    return photo ? this.session.cutoutResult(photo) : null;
  }

  /** Con productos sumados, la miniatura los muestra ya acomodados. */
  get templateRender(): ((template: PhotoTemplate) => string) | null {
    if (!this.settings.extras.length || this.photo?.bgStatus !== 'done') return null;
    return (template) => {
      const layers = this.session.previewLayers(
        templatePatch(template, this.settings),
        this.logo,
      );
      const full = outputSize(this.photo!.source, layers.settings.crop);
      const factor = 240 / Math.max(full.width, full.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(full.width * factor);
      canvas.height = Math.round(full.height * factor);
      composePhoto(canvas.getContext('2d')!, canvas, layers);
      return canvas.toDataURL('image/png');
    };
  }

  /** Un solo paso de deshacer; lo escrito se confirma antes de reemplazarlo. */
  async applyTemplate(template: PhotoTemplate): Promise<void> {
    this.menu = null;
    this.refresh();
    const photos = this.session.applyAll ? this.session.photos : [this.photo!];
    const written = photos.some((photo) =>
      photo.settings.texts.some((item) => item.text !== item.initial),
    );
    if (written) {
      const confirmed = await firstValueFrom(
        this.dialogs.openConfirm({
          title: 'Usar la plantilla',
          message: REPLACE_TEXTS_MESSAGE,
          confirmLabel: 'Reemplazar',
          cancelLabel: 'Cancelar',
        }),
      );
      if (!confirmed || this.destroyed) return;
    }
    this.selectedId = null;
    this.session.applyTemplate(templatePatch(template, this.settings));
    this.refresh();
  }

  addText(): void {
    const texts = this.settings.texts;
    if (!this.photo || texts.length >= MAX_TEXTS) return;
    const item = newText({
      text: 'Tu texto',
      marker: 'Tu texto',
      x: 0.5,
      y: 0.12,
      size: 0.075,
      bold: true,
    });
    item.y = this.freeHeight(item);
    this.menu = null;
    this.stopFixing();
    this.session.update({ texts: [...texts, item] });
    this.selectedId = item.id;
    this.cdr.detectChanges();
    const field = this.host.nativeElement.querySelector<HTMLTextAreaElement>(
      `[data-text="${item.id}"] textarea`,
    );
    field?.focus();
    field?.select();
  }

  /** Altura donde el texto nuevo no tape a otro. */
  private freeHeight(item: TextItem): number {
    const crop = this.settings.crop;
    const box = outputSize(this.photo!.source, crop);
    const taken = this.settings.texts.map((text) => textBox(box, text, crop));
    const free = [0.12, 0.88, 0.25, 0.75, 0.38, 0.62].find((y) => {
      const at = textBox(box, { ...item, y }, crop);
      return taken.every(
        (other) => at.y >= other.y + other.height || other.y >= at.y + at.height,
      );
    });
    return free ?? 0.5;
  }

  get rowEditing(): boolean {
    return this.pinned && !this.fixing && !this.erasing && !!(this.selectedText || this.selectedPart);
  }

  /** Se entró a una fila de texto o de producto. */
  editRow(id: string): void {
    this.pinned = true;
    this.selectText(id);
  }

  selectText(id: string | null): void {
    this.selectedId = id;
    this.cdr.markForCheck();
  }

  editText(id: string, { patch, group }: TextEdit): void {
    this.changeText(id, patch, group ? `${group}-${id}-${this.typing}` : null);
    if (patch.text !== undefined || patch.bold !== undefined) {
      void loadTextFonts(this.settings.texts).then(() => this.refresh());
    }
  }

  endTextEdit(): void {
    this.typing++;
  }

  removeText(id: string): void {
    this.session.update({ texts: this.settings.texts.filter((item) => item.id !== id) });
    if (this.selectedId === id) this.selectedId = null;
  }

  get selectedText(): TextItem | null {
    return this.view.texts.find((item) => item.id === this.selectedId) ?? null;
  }

  /** Recuadro del texto elegido, en porcentajes: nunca forma parte de la foto. */
  get selection(): { left: string; top: string; width: string; height: string } | null {
    if (!this.photo) return null;
    const box = outputSize(this.photo.source, this.view.crop);
    const item = this.selectedText;
    let at: Rect;
    if (item) at = textBox(box, item, this.view.crop);
    else {
      const id = this.selectedPart?.id;
      const layer = id
        ? this.session.layers(this.photo, null, true).extras?.find((extra) => extra.id === id)
        : null;
      if (!layer) return null;
      const rect = productRect(box, layer.image, layer.bounds, layer);
      at = {
        x: rect.x / box.width,
        y: rect.y / box.height,
        width: rect.width / box.width,
        height: rect.height / box.height,
      };
    }
    const percent = (value: number) => `${value * 100}%`;
    return {
      left: percent(at.x),
      top: percent(at.y),
      width: percent(at.width),
      height: percent(at.height),
    };
  }

  /** Datos sin completar en lo que se va a descargar o guardar. */
  get missing(): string {
    const photos = this.session.applyAll ? this.session.photos : [this.photo];
    const markers = photos.flatMap((photo) =>
      photo ? pendingMarkers(this.session.effective(photo).texts) : [],
    );
    return [...new Set(markers)].join(', ');
  }

  private changeText(id: string, patch: Partial<TextItem>, tag: string | null): void {
    const texts = this.settings.texts.map((item) =>
      item.id === id ? { ...item, ...patch } : item,
    );
    this.session.update({ texts }, tag);
  }

  /** Mueve un texto sin dejarlo salir de la foto. */
  private moveText(id: string, x: number, y: number, tag: string): void {
    const item = this.settings.texts.find((text) => text.id === id);
    if (!item || !this.photo) return;
    const crop = this.settings.crop;
    const at = textBox(outputSize(this.photo.source, crop), { ...item, x, y }, crop);
    this.changeText(id, { x: at.x + at.width / 2, y: at.y + at.height / 2 }, tag);
  }

  private textCenter(item: TextItem): { x: number; y: number } {
    const at = textBox(outputSize(this.photo!.source, this.view.crop), item, this.view.crop);
    return { x: at.x + at.width / 2, y: at.y + at.height / 2 };
  }

  /** El texto de arriba en ese punto, con un área mínima para el dedo. */
  private textAt(event: PointerEvent): TextItem | null {
    const canvas = this.canvas?.nativeElement;
    if (!canvas || !this.photo) return null;
    const bounds = canvas.getBoundingClientRect();
    const box = outputSize(this.photo.source, this.view.crop);
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    const hit = [...this.view.texts].reverse().find((item) => {
      const at = textBox(box, item, this.view.crop);
      const extraX = Math.max(0, 40 / bounds.width - at.width) / 2;
      const extraY = Math.max(0, 40 / bounds.height - at.height) / 2;
      return (
        x >= at.x - extraX &&
        x <= at.x + at.width + extraX &&
        y >= at.y - extraY &&
        y <= at.y + at.height + extraY
      );
    });
    return hit ?? null;
  }

  /** «Cambiar» o «Ajustar», en la lista de lo aplicado: abre el mismo desplegable. */
  openMenu(menu: 'background' | 'enhance', event: Event): void {
    event.stopPropagation();
    this.menu = menu;
    this.cdr.markForCheck();
  }

  /** La sombra se ve: está prendida y el fondo, borrado. */
  get shadowOn(): boolean {
    return !!this.settings.shadow && this.settings.removeBg;
  }

  /** Sin recorte no hay sombra: prenderla también borra el fondo. */
  toggleShadow(): void {
    if (this.shadowOn) this.removeShadow();
    else {
      this.session.update({
        shadow: this.settings.shadow ?? { ...DEFAULT_SHADOW },
        removeBg: true,
      });
    }
  }

  setShadow(patch: Partial<ShadowSettings>): void {
    const shadow = this.settings.shadow;
    if (shadow) this.session.update({ shadow: { ...shadow, ...patch } });
  }

  removeShadow(): void {
    this.session.update({ shadow: null });
  }

  toggleAutoEnhance(): void {
    this.setEnhance({ auto: !this.settings.enhance?.auto });
  }

  /** Un arrastre entero es un solo paso de deshacer. */
  adjustEnhance({ control, value }: EnhanceChange): void {
    this.setEnhance({ [control]: value }, `enhance-${control}-${this.adjustCount}`);
  }

  endAdjust(): void {
    this.adjustCount++;
  }

  resetEnhance(): void {
    this.setEnhance({ brightness: 0, contrast: 0, color: 0 });
  }

  removeEnhance(): void {
    this.session.update({ enhance: null });
  }

  get enhanceText(): string {
    const enhance = this.settings.enhance;
    if (!enhance) return '';
    const values = (
      [
        ['Brillo', enhance.brightness],
        ['Contraste', enhance.contrast],
        ['Color', enhance.color],
      ] as const
    )
      .filter(([, value]) => value)
      .map(([label, value]) => `${label} ${value > 0 ? '+' : ''}${value}`);
    return [...(enhance.auto ? ['Mejorar solo'] : []), ...values].join(' · ');
  }

  private setEnhance(patch: Partial<EnhanceSettings>, tag: string | null = null): void {
    const enhance = { ...(this.settings.enhance ?? NO_ENHANCE), ...patch };
    this.session.update({ enhance: enhanceOrNull(enhance) }, tag);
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
        image = await this.photoUrls.open(item.url);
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
    this.session.setCrop(crop);
    this.refresh();
  }

  setScale(value: string): void {
    this.session.update({ scale: Number(value), manual: true }, 'scale');
  }

  center(): void {
    this.session.update({ scale: 100, offsetX: 0, offsetY: 0, manual: true });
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
      if (kind === 'part') {
        const name = withoutExtension(file.name);
        await this.openPart(async () => ({ name, bitmap, cutout: null }));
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
    const hit = this.textAt(event);
    const part = hit ? null : this.partAt(event);
    this.selectText(hit?.id ?? part?.id ?? null);
    const center = hit ? this.textCenter(hit) : part;
    const offset = this.clamped(this.settings);
    const offsetX = center?.x ?? offset.offsetX;
    const offsetY = center?.y ?? offset.offsetY;
    this.drag = {
      text: hit?.id ?? null,
      part: part?.id ?? null,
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
    const x = drag.offsetX + (event.clientX - drag.x) / box.width;
    const y = drag.offsetY + (event.clientY - drag.y) / box.height;
    if (drag.text) this.moveText(drag.text, x, y, drag.tag);
    else if (drag.part) this.movePartTo(drag.part, x, y, drag.tag);
    else this.move(x, y, drag.tag);
  }

  onPointerUp(): void {
    if (!this.selectedId) this.pinned = false;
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
    const text = this.selectedText;
    const part = this.selectedPart;
    if (event.key === 'Delete' && (text || part)) {
      event.preventDefault();
      if (text) this.removeText(text.id);
      else this.removePart(part!.id);
      return;
    }
    if (!step || !this.photo || this.session.showOriginal) return;
    event.preventDefault();
    if (text) {
      const center = this.textCenter(text);
      this.moveText(text.id, center.x + step[0], center.y + step[1], 'text-keys');
      return;
    }
    if (part) {
      this.movePartTo(part.id, part.x + step[0], part.y + step[1], 'part-keys');
      return;
    }
    const { offsetX, offsetY } = this.clamped(this.settings);
    this.move(offsetX + step[0], offsetY + step[1], 'keys');
  }

  /** Esc con un desplegable abierto lo cierra solo a él, no el diálogo. */
  @HostListener('keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.menu && !this.selectedText && !this.selectedPart) return;
    event.preventDefault();
    event.stopPropagation();
    if (this.menu) this.menu = null;
    else this.selectedId = null;
    this.cdr.markForCheck();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (!this.menu) return;
    const wrap = {
      crop: this.cropWrap,
      background: this.bgWrap,
      enhance: this.enhanceWrap,
      more: this.moreWrap,
      templates: this.moreWrap,
      parts: this.moreWrap,
      upscale: this.moreWrap,
    }[this.menu];
    if (wrap?.nativeElement.contains(event.target as Node)) return;
    this.menu = null;
    this.cdr.markForCheck();
  }

  /** El producto sumado que se ve en ese punto; el de más adelante gana. */
  private partAt(event: PointerEvent): ExtraItem | null {
    const canvas = this.canvas?.nativeElement;
    if (!canvas || !this.photo || !this.view.extras.length) return null;
    const bounds = canvas.getBoundingClientRect();
    const box = outputSize(this.photo.source, this.view.crop);
    const x = ((event.clientX - bounds.left) / bounds.width) * box.width;
    const y = ((event.clientY - bounds.top) / bounds.height) * box.height;
    const layers = this.session.layers(this.photo, null, true);
    const stack: (ProductLayer | null)[] = [...(layers.extras ?? [])];
    stack.splice(layers.mainAt ?? 0, 0, null);
    stack.reverse();
    // Primero el píxel justo; después, un margen para el dedo.
    const reach = (10 * box.width) / bounds.width;
    for (const spread of [0, reach]) {
      for (const layer of stack) {
        const hit = this.opaque(box, layers, layer, x, y, spread);
        if (!hit) continue;
        return layer ? (this.view.extras.find((item) => item.id === layer.id) ?? null) : null;
      }
    }
    return null;
  }

  /** Si hay algo visible del producto (`null`: el principal) en ese punto. */
  private opaque(
    box: { width: number; height: number },
    layers: CompositionLayers,
    layer: ProductLayer | null,
    x: number,
    y: number,
    spread: number,
  ): boolean {
    const image = layer ? layer.image : layers.photo;
    const rect = layer
      ? imageRect(productRect(box, image, layer.bounds, layer), layer.bounds)
      : photoRect(box, image, layers.settings, layers.cutout);
    const probe = document.createElement('canvas');
    probe.width = probe.height = 1;
    const ctx = probe.getContext('2d', { willReadFrequently: true })!;
    const offsets = spread
      ? [[-spread, 0], [spread, 0], [0, -spread], [0, spread]]
      : [[0, 0]];
    return offsets.some(([dx, dy]) => {
      const u = (x + dx - rect.x) / rect.width;
      const v = (y + dy - rect.y) / rect.height;
      if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
      ctx.clearRect(0, 0, 1, 1);
      ctx.drawImage(image, Math.floor(u * image.width), Math.floor(v * image.height), 1, 1, 0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3] >= 128;
    });
  }

  /** Dibuja la vista previa con la misma composición que la exportación. */
  draw(): void {
    const area = this.area?.nativeElement;
    const canvas = this.canvas?.nativeElement;
    const photo = this.photo;
    if (!area || !canvas || !photo || this.fixing || this.erasing) return;
    const view = this.view;
    const layers = this.session.showOriginal
      ? { photo: photo.source, cutout: false, settings: view, logo: null }
      : this.session.layers(photo, this.logo, true);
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
    const layers = this.session.layers(photo, null, true);
    return clampOffset(
      outputSize(photo.source, settings.crop),
      layers.photo,
      settings,
      layers.cutout,
    );
  }

  private move(offsetX: number, offsetY: number, tag: string): void {
    const next = this.clamped({ ...this.settings, offsetX, offsetY });
    this.session.update({ ...next, manual: true }, tag);
  }

  /** Recién abierto y ya dibujado: que se vea entero sobre el pie fijo. */
  private reveal(
    menu: ElementRef<HTMLElement> | undefined,
    block: ScrollLogicalPosition = 'nearest',
  ): void {
    if (menu) requestAnimationFrame(() => menu.nativeElement.scrollIntoView({ block }));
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
