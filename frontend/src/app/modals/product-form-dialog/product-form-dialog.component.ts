import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';
import { UnsavedDialogRegistry } from '../unsaved-dialog-guard';
import { Product } from '../../core/models';
import { BreakpointService } from '../../core/services/breakpoint.service';
import { FormDialogShellComponent } from '../form-dialog-shell/form-dialog-shell.component';
import { ProductEditorComponent } from '../../pages/products/product-editor/product-editor.component';
import type { ProductFormPreset } from '../../pages/products/product-form/product-form.view-model';
import { CatalogFacade } from '../../store/catalog/catalog.facade';
import { FormDialogService } from '../form-dialog.service';

export interface ProductFormDialogData {
  /** Valores iniciales (combo armado desde un .3mf con varias placas). */
  preset?: ProductFormPreset | null;
}

/**
 * Alta de un producto en medio de otro formulario (selector de piezas), que
 * necesita recibir lo guardado. El resto usa la pantalla `productos/nuevo`.
 */
@Component({
  standalone: true,
  imports: [FormDialogShellComponent, ProductEditorComponent],
  template: `
    <app-form-dialog-shell
      title="Nuevo producto"
      [subtitle]="isMobile() ? '' : 'El precio se calcula solo a medida que cargás material y tiempos'"
      size="xl"
      [stickyHeader]="true"
      (close)="editor?.cancel()"
    >
      <app-product-editor
        [preset]="preset"
        (saved)="close($event)"
        (closed)="close()"
        (comboRequested)="openCombo($event)"
      />
    </app-form-dialog-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFormDialogComponent {
  private readonly formDialogs = inject(FormDialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(DialogRef<Product>);
  private readonly breakpoint = inject(BreakpointService);
  private readonly catalog = inject(CatalogFacade);

  @ViewChild(ProductEditorComponent) editor?: ProductEditorComponent;

  readonly isMobile = this.breakpoint.isMobile;
  readonly preset = inject<ProductFormDialogData>(DIALOG_DATA).preset ?? null;
  private closing = false;

  constructor() {
    this.dialogRef.disableClose = true;
    // Navegar (atrás del navegador, etc.) con cambios sin guardar pregunta
    // "¿descartar?" vía guard de ruta; si se confirma, el diálogo se cierra.
    const unregister = inject(UnsavedDialogRegistry).register(
      () => !this.closing && !!this.editor?.hasUnsavedChanges(),
      'el producto',
    );
    this.destroyRef.onDestroy(unregister);
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.close());
    this.dialogRef.backdropClick
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.editor?.cancel());
    this.dialogRef.keydownEvents
      .pipe(
        filter((event) => event.key === 'Escape'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        event.preventDefault();
        this.editor?.cancel();
      });
  }

  /**
   * «Generar todas las placas»: las piezas ya están creadas; este formulario se
   * cierra y se abre el del combo precargado (no se guarda solo).
   */
  openCombo(preset: ProductFormPreset): void {
    this.close();
    this.formDialogs.openProduct(preset).subscribe((saved) => {
      if (saved) {
        this.catalog.upsertProduct(saved);
        this.catalog.productCreated();
      }
    });
  }

  close(saved?: Product): void {
    if (this.closing) return;
    this.closing = true;
    this.dialogRef.close(saved);
  }
}
