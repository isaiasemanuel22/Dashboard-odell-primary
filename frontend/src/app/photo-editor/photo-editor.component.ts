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
import { EnhanceChange, EnhanceMenuComponent } from './enhance-menu.component';
import { TemplatesMenuComponent } from './templates-menu.component';
import { TextEdit, TextRowComponent } from './text-row.component';
import { PhotoTemplate, templatePatch } from './photo-templates';
import { loadTextFonts, textBox } from './photo-text.util';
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
  MAX_TEXTS,
  enhanceOrNull,
  newText,
  pendingMarkers,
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
export const REPLACE_TEXTS_MESSAGE =
  'La plantilla reemplaza los textos que escribiste. Podés volver con «Deshacer».';
export const DELETE_BACKGROUND_MESSAGE =
  'Se quita para todo el equipo. Las fotos ya guardadas no cambian';

let localBackground = 0;

/** Editor de una foto. El estado vive en la sesión, que la arma cada pantalla. */
@Component({
  selector: 'db-photo-editor',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    PhotoCorrectorComponent,
    BackgroundMenuComponent,
    EnhanceMenuComponent,
    TemplatesMenuComponent,
    TextRowComponent,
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
  @ViewChild('enhanceWrap') private enhanceWrap?: ElementRef<HTMLElement>;
  @ViewChild('moreWrap') private moreWrap?: ElementRef<HTMLElement>;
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
  menu: 'crop' | 'background' | 'enhance' | 'more' | 'templates' | null = null;
  readonly maxTexts = MAX_TEXTS;
  /** Texto elegido sobre la foto. */
  selectedId: string | null = null;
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
    /** Texto que se arrastra; sin él se mueve la foto. */
    text: string | null;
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
      if (this.fixingId && !this.fixing) this.fixingId = null;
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
    return (
      !s.removeBg &&
      !s.background &&
      !s.logo &&
      !s.frame &&
      !s.shadow &&
      !s.enhance &&
      !s.texts.length &&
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

  toggleMenu(menu: 'crop' | 'background' | 'enhance' | 'more'): void {
    const open = this.menu === menu || (menu === 'more' && this.menu === 'templates');
    this.menu = open ? null : menu;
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
    this.session.update(templatePatch(template, this.settings));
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
    const item = this.selectedText;
    if (!item || !this.photo) return null;
    const box = outputSize(this.photo.source, this.view.crop);
    const at = textBox(box, item, this.view.crop);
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
    const hit = this.textAt(event);
    this.selectText(hit?.id ?? null);
    const center = hit ? this.textCenter(hit) : null;
    const offset = this.clamped(this.settings);
    const offsetX = center?.x ?? offset.offsetX;
    const offsetY = center?.y ?? offset.offsetY;
    this.drag = {
      text: hit?.id ?? null,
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
    else this.move(x, y, drag.tag);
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
    const text = this.selectedText;
    if (text && event.key === 'Delete') {
      event.preventDefault();
      this.removeText(text.id);
      return;
    }
    if (!step || !this.photo || this.session.showOriginal) return;
    event.preventDefault();
    if (text) {
      const center = this.textCenter(text);
      this.moveText(text.id, center.x + step[0], center.y + step[1], 'text-keys');
      return;
    }
    const { offsetX, offsetY } = this.clamped(this.settings);
    this.move(offsetX + step[0], offsetY + step[1], 'keys');
  }

  /** Esc con un desplegable abierto lo cierra solo a él, no el diálogo. */
  @HostListener('keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.menu && !this.selectedText) return;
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
    }[this.menu];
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
    this.session.update(next, tag);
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
