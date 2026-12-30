import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { Drawable } from './photo-composition.util';
import { createCanvas } from './photo-files.util';
import { PhotoSettings } from './photo-settings';
import { PHOTO_TEMPLATES, PhotoTemplate, silhouette, templateThumb } from './photo-templates';
import { loadTextFonts } from './photo-text.util';

/** Las miniaturas se arman desde una copia chica: seis dibujos no se notan. */
const SOURCE_SIDE = 320;

/** Desplegable de «Plantillas», con miniaturas de la foto en curso. */
@Component({
  selector: 'db-templates-menu',
  standalone: true,
  templateUrl: './templates-menu.component.html',
  styleUrl: './templates-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatesMenuComponent implements OnInit {
  private readonly cdr = inject(ChangeDetectorRef);

  /** El recorte de la foto; `null` si todavía no hay. */
  @Input() cutout: Drawable | null = null;
  @Input({ required: true }) settings!: PhotoSettings;
  @Input() logo: Drawable | null = null;
  /** Con varios productos la miniatura la arma el editor. */
  @Input() render: ((template: PhotoTemplate) => string) | null = null;
  @Output() pick = new EventEmitter<PhotoTemplate>();

  readonly templates = PHOTO_TEMPLATES;
  thumbs: Record<string, string> = {};

  async ngOnInit(): Promise<void> {
    await loadTextFonts();
    const photo = this.cutout ? this.shrink(this.cutout) : silhouette();
    this.thumbs = Object.fromEntries(
      this.templates.map((item) => [
        item.id,
        this.render?.(item) ?? templateThumb(item, photo, this.settings, this.logo),
      ]),
    );
    this.cdr.markForCheck();
  }

  private shrink(image: Drawable): HTMLCanvasElement {
    const factor = Math.min(1, SOURCE_SIDE / Math.max(image.width, image.height));
    const small = createCanvas({ width: image.width * factor, height: image.height * factor });
    small.getContext('2d')!.drawImage(image, 0, 0, small.width, small.height);
    return small;
  }
}
