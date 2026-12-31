import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Product } from '../core/models';
import { resolveMediaUrl } from '../shared/utils/media-url.util';
import { CatalogFacade } from '../store/catalog/catalog.facade';
import type { PartChoice } from './parts-menu.component';

const MAX_RESULTS = 30;

/** Sin tildes ni mayúsculas, para buscar. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** «De otro producto»: busca en el catálogo y devuelve una de sus fotos. */
@Component({
  selector: 'db-catalog-picker',
  standalone: true,
  templateUrl: './catalog-picker.component.html',
  styleUrl: './catalog-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogPickerComponent implements OnInit {
  private readonly catalog = inject(CatalogFacade);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  @Output() pick = new EventEmitter<PartChoice>();

  /** Al aparecer toma el foco: se escribe directo y Esc cierra el desplegable. */
  @ViewChild('search') set search(input: ElementRef<HTMLInputElement> | undefined) {
    input?.nativeElement.focus({ preventScroll: true });
  }

  status: 'loading' | 'ready' | 'error' = 'loading';
  query = '';
  /** Producto elegido, cuando tiene más de una foto. */
  chosen: Product | null = null;
  private products: Product[] = [];

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.status = 'loading';
    this.catalog
      .getAllProductsOnce()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (products) => {
          this.products = products
            .filter((product) => product.images?.length)
            .sort((a, b) => a.name.localeCompare(b.name, 'es'));
          this.status = 'ready';
          this.cdr.markForCheck();
        },
        error: () => {
          this.status = 'error';
          this.cdr.markForCheck();
        },
      });
  }

  get matches(): Product[] {
    const words = plain(this.query).split(' ').filter(Boolean);
    return this.products.filter((product) => {
      const name = plain(product.name);
      return words.every((word) => name.includes(word));
    });
  }

  get shown(): Product[] {
    return this.matches.slice(0, MAX_RESULTS);
  }

  url(source: string): string {
    return resolveMediaUrl(source) ?? source;
  }

  /** Con una sola foto va directo. */
  choose(product: Product): void {
    if (product.images.length === 1) this.send(product, product.images[0]);
    else this.chosen = product;
  }

  send(product: Product, image: string): void {
    const url = this.url(image);
    this.pick.emit({ key: url, name: product.name, thumb: url, source: url });
  }
}
