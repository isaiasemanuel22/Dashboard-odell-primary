import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { Location } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Product } from '../../../core/models';
import { ProductsService } from '../../../core/services/products.service';
import { CatalogFacade } from '../../../store/catalog/catalog.facade';
import { extractApiErrorMessage } from '../../../shared/utils/api-error';
import { ProductEditorComponent } from '../product-editor/product-editor.component';
import type { ProductFormPreset } from '../product-form/product-form.view-model';

/** Pantalla `productos/nuevo` y `productos/:id/editar`. */
@Component({
  selector: 'app-product-edit-page',
  standalone: true,
  imports: [RouterLink, ProductEditorComponent],
  templateUrl: './product-edit-page.component.html',
  styleUrl: './product-edit-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductEditPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productsService = inject(ProductsService);
  private readonly catalog = inject(CatalogFacade);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild(ProductEditorComponent) editor?: ProductEditorComponent;

  private readonly id = this.route.snapshot.paramMap.get('id');
  /** De dónde se llegó (listado, ficha o inicio). Sobrevive a la recarga. */
  private readonly returnTo = internalUrl(
    (inject(Location).getState() as { returnTo?: unknown } | null)?.returnTo,
  );

  product: Product | null = null;
  preset: ProductFormPreset | null = null;
  /** Cambia para armar el formulario de nuevo (combo desde .3mf). */
  version = 0;
  loading = !!this.id;
  notFound = false;
  loadError = '';
  private leaving = false;

  get title(): string {
    return this.id ? 'Editar producto' : 'Nuevo producto';
  }

  ngOnInit(): void {
    if (this.id) this.load();
  }

  load(): void {
    this.loading = true;
    this.notFound = false;
    this.loadError = '';
    this.productsService
      .getProduct(this.id!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (product) => {
          this.product = product;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.loading = false;
          this.notFound = err?.status === 404;
          this.loadError = this.notFound
            ? 'No encontramos ese producto. Puede que se haya eliminado.'
            : extractApiErrorMessage(err, 'No se pudo cargar el producto');
          this.cdr.markForCheck();
        },
      });
  }

  hasUnsavedChanges(): boolean {
    return !this.leaving && !!this.editor?.hasUnsavedChanges();
  }

  /** Recargar o cerrar la pestaña: el aviso es el del navegador. */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  onSaved(saved: Product): void {
    // La respuesta trae processCost/nonProcessPrice: la tarjeta muestra el
    // margen del proceso enseguida, sin esperar la recarga.
    this.catalog.upsertProduct(saved);
    if (!this.id) this.catalog.productCreated();
    this.leaving = true;
    this.leave();
  }

  /** Cancelar: con cambios, el guard de la ruta pregunta antes de salir. */
  leave(): void {
    void this.router.navigateByUrl(this.returnTo, { replaceUrl: true });
  }

  /** «Generar todas las placas»: las piezas ya se crearon; sigue el combo. */
  openCombo(preset: ProductFormPreset): void {
    this.preset = preset;
    this.version++;
    this.cdr.markForCheck();
    window.scrollTo(0, 0);
  }
}

function internalUrl(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') ? value : '/productos';
}
