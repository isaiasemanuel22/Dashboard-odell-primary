import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { firstValueFrom, map } from 'rxjs';
import { DbAutocompleteComponent } from '../../components/dashboard-form/db-autocomplete/db-autocomplete.component';
import { DbButtonComponent } from '../../components/db-button/db-button.component';
import { MediaUploadService } from '../../core/services/media-upload.service';
import { ProductCatalogService } from '../../core/services/product-catalog.service';
import { ProductsService } from '../../core/services/products.service';
import { guardDialogDismiss } from '../../modals/dialog-dismiss-guard';
import { FormDialogShellComponent } from '../../modals/form-dialog-shell/form-dialog-shell.component';
import { extractApiErrorMessage } from '../../shared/utils/api-error';
import { CatalogFacade } from '../../store/catalog/catalog.facade';

/** Agrega la foto al final de las del producto. Cierra con el nombre del producto. */
@Component({
  standalone: true,
  imports: [FormsModule, DbAutocompleteComponent, DbButtonComponent, FormDialogShellComponent],
  template: `
    <app-form-dialog-shell title="Guardar en un producto" size="md" (close)="cancel()">
      <div class="save-product">
        <db-autocomplete
          label="Producto"
          placeholder="Buscar producto"
          [allowCreate]="false"
          [preserveCase]="true"
          [options]="options()"
          [disabled]="saving()"
          [ngModel]="productId()"
          (ngModelChange)="productId.set($event)"
        />
        <p>La foto se agrega al final de las fotos del producto.</p>
        @if (error()) {
          <p class="save-product__error" role="alert">{{ error() }}</p>
        }
      </div>
      <db-button modalFooter label="Cancelar" variant="secondary" format="soft" [disabled]="saving()" (clicked)="cancel()" />
      <db-button modalFooter [label]="saving() ? 'Guardando…' : 'Guardar'" format="solid" [disabled]="saving() || !productId()" (clicked)="save()" />
    </app-form-dialog-shell>
  `,
  styles: [
    `
      .save-product {
        min-height: 320px;
      }
      .save-product p {
        color: #64748b;
        font-size: 13px;
      }
      .save-product .save-product__error {
        color: #dc2626;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SaveToProductDialogComponent {
  private readonly data = inject<{ file: File }>(DIALOG_DATA);
  private readonly dialogRef = inject(DialogRef<string>);
  private readonly products = inject(ProductsService);
  private readonly uploads = inject(MediaUploadService);
  private readonly catalog = inject(CatalogFacade);

  readonly productId = signal('');
  readonly saving = signal(false);
  readonly error = signal('');
  readonly options = toSignal(
    inject(ProductCatalogService)
      .getAllProducts(true)
      .pipe(
        map((list) =>
          [...list]
            .sort((a, b) => a.name.localeCompare(b.name, 'es'))
            .map((product) => ({ value: product.id, label: product.name })),
        ),
      ),
    { initialValue: [] },
  );
  /** Si falla el guardado, el reintento no vuelve a subir la foto. */
  private url = '';

  constructor() {
    guardDialogDismiss(this.dialogRef, inject(DestroyRef), () => this.cancel());
  }

  cancel(): void {
    if (!this.saving()) this.dialogRef.close();
  }

  async save(): Promise<void> {
    const id = this.productId();
    if (!id || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      this.url ||= await firstValueFrom(this.uploads.uploadProductImage(this.data.file));
      // Se relee justo antes de guardar para no pisar fotos nuevas.
      const current = await firstValueFrom(this.products.getProduct(id));
      const saved = await firstValueFrom(
        this.products.updateProduct(id, {
          images: [...(current.images ?? []), this.url],
        }),
      );
      this.catalog.upsertProduct(saved);
      this.dialogRef.close(saved.name);
    } catch (error) {
      this.error.set(
        extractApiErrorMessage(
          error as { error?: { message?: string | string[] } },
          'No se pudo guardar la foto en el producto.',
        ),
      );
      this.saving.set(false);
    }
  }
}
