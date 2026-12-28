import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { DialogRef } from '@angular/cdk/dialog';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { DbButtonComponent, DbStateMessageComponent } from '@general-components';
import { DbSelectComponent } from '@dashboard-form';
import { Category } from '../../core/models';
import { ProductsService } from '../../core/services/products.service';
import { CatalogFacade } from '../../store/catalog/catalog.facade';
import { extractApiErrorMessage } from '../../shared/utils/api-error';
import {
  buildCategoryTree,
  countProductsInCategories,
  expandCategoryIds,
  hasSubcategories,
  mergeTargets,
} from '../../shared/utils/category-tree.util';
import { guardDialogDismiss } from '../dialog-dismiss-guard';
import { FormDialogShellComponent } from '../form-dialog-shell/form-dialog-shell.component';
import { FormDialogService } from '../form-dialog.service';

/** Administrador de categorías y subcategorías de Productos (§29.6: manda Odell). */
@Component({
  standalone: true,
  imports: [
    FormsModule,
    NgTemplateOutlet,
    FormDialogShellComponent,
    DbButtonComponent,
    DbSelectComponent,
    DbStateMessageComponent,
  ],
  templateUrl: './category-manager-dialog.component.html',
  styleUrl: './category-manager-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryManagerDialogComponent implements OnInit {
  private readonly catalog = inject(CatalogFacade);
  private readonly productsService = inject(ProductsService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly dialogRef = inject(DialogRef);
  private readonly destroyRef = inject(DestroyRef);

  private readonly categories = toSignal(this.catalog.categories$, {
    initialValue: [] as Category[],
  });
  private readonly products = toSignal(this.catalog.allProducts$, {
    initialValue: [],
  });
  /** Sin el catálogo completo no hay cantidades: no se puede unir ni borrar. */
  readonly productsReady = toSignal(this.catalog.allProductsLoaded$, {
    initialValue: false,
  });
  private readonly loaded = toSignal(this.catalog.loaded$, {
    initialValue: false,
  });
  private readonly loading = toSignal(this.catalog.loading$, {
    initialValue: false,
  });
  private readonly loadError = toSignal(this.catalog.error$, {
    initialValue: null,
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Al abrir «Unir»: que se vea el panel y el foco vaya al selector. */
  @ViewChild('mergePanel') set mergePanel(
    panel: ElementRef<HTMLElement> | undefined,
  ) {
    if (!panel) return;
    // Después del render, cuando el selector ya está dentro del panel.
    setTimeout(() => {
      panel.nativeElement.scrollIntoView({ block: 'nearest' });
      panel.nativeElement.querySelector('select')?.focus();
    });
  }

  readonly tree = computed(() => buildCategoryTree(this.categories()));
  readonly showError = computed(
    () => !this.categories().length && this.loadError() !== null,
  );
  readonly showLoading = computed(
    () => !this.categories().length && (this.loading() || !this.loaded()),
  );

  readonly busy = signal(false);
  readonly mergingId = signal<string | null>(null);
  readonly targetId = signal('');

  readonly targetOptions = computed(() => {
    const source = this.find(this.mergingId());
    return source
      ? mergeTargets(source, this.categories()).map(({ category, label }) => ({
          value: category.id,
          label,
        }))
      : [];
  });

  ngOnInit(): void {
    this.catalog.load();
    guardDialogDismiss(this.dialogRef, this.destroyRef, () => {
      if (this.mergingId()) this.cancelMerge();
      else this.close();
    });
  }

  close(): void {
    this.dialogRef.close();
  }

  retry(): void {
    this.catalog.load(true);
  }

  /** En una principal cuenta también lo de sus subcategorías, sin repetir. */
  countLabel(category: Category): string {
    if (!this.productsReady()) return 'Contando productos…';
    const count = countProductsInCategories(
      this.products(),
      expandCategoryIds(category.id, this.categories()),
    );
    return this.productsText(count);
  }

  create(parent: Category | null = null): void {
    this.formDialogs
      .openCategory(undefined, null, parent?.id)
      .subscribe((saved) => {
        if (!saved) return;
        this.catalog.upsertCategory(saved);
        this.reveal(saved.id);
      });
  }

  /** Deja a la vista la categoría recién creada. */
  private reveal(id: string): void {
    setTimeout(() => {
      const row = this.host.nativeElement.querySelector<HTMLElement>(
        `[data-category-id="${id}"]`,
      );
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'center' });
    });
  }

  edit(category: Category): void {
    this.formDialogs.openCategory(undefined, category).subscribe((saved) => {
      if (saved) this.catalog.upsertCategory(saved);
    });
  }

  startMerge(category: Category): void {
    this.targetId.set('');
    this.mergingId.set(category.id);
  }

  cancelMerge(): void {
    this.mergingId.set(null);
    this.targetId.set('');
  }

  confirmMerge(source: Category): void {
    const target = this.find(this.targetId());
    if (!target || this.busy() || !this.productsReady()) return;
    const count = this.directCount(source);
    const subs = this.tree().find((n) => n.category.id === source.id)?.children
      .length;
    const moving =
      count === 1
        ? `1 producto pasa de «${source.name}» a «${target.name}»`
        : `${count} productos pasan de «${source.name}» a «${target.name}»`;
    const subsText = subs
      ? ` ${subs === 1 ? 'Su subcategoría pasa' : `Sus ${subs} subcategorías pasan`} a estar dentro de «${target.name}».`
      : '';
    this.formDialogs
      .openConfirm({
        title: 'Unir categorías',
        message: `${moving} y «${source.name}» se borra.${subsText} No se puede deshacer.`,
        confirmLabel: 'Unir',
        tone: 'danger',
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.run(
          this.productsService.mergeCategory(source.id, target.id),
          (merged) => {
            this.cancelMerge();
            this.catalog.upsertCategory(merged);
            this.catalog.removeCategory(source.id);
          },
          'No se pudieron unir las categorías',
        );
      });
  }

  remove(category: Category): void {
    if (this.busy() || !this.productsReady()) return;
    const count = this.directCount(category);
    const withSubs = hasSubcategories(category, this.categories());
    if (count || withSubs) {
      const has = [
        count ? this.productsText(count) : '',
        withSubs ? 'subcategorías' : '',
      ]
        .filter(Boolean)
        .join(' y ');
      this.alert(
        'No se puede borrar todavía',
        `«${category.name}» tiene ${has}. Unila con otra categoría o mové primero lo que tiene.`,
      );
      return;
    }
    this.formDialogs
      .openConfirm({
        title: 'Borrar categoría',
        message: `¿Borrar «${category.name}»?`,
        confirmLabel: 'Borrar',
        confirmVariant: 'delete',
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.run(
          this.productsService.deleteCategory(category.id),
          () => this.catalog.removeCategory(category.id),
          'No se pudo borrar la categoría',
        );
      });
  }

  private run<T>(
    request: Observable<T>,
    onSuccess: (result: T) => void,
    errorText: string,
  ): void {
    this.busy.set(true);
    // Sin takeUntilDestroyed: aunque se cierre, el catálogo tiene que refrescarse.
    request.subscribe({
      next: (result) => {
        this.busy.set(false);
        onSuccess(result);
        this.refreshCatalog();
      },
      error: (err) => {
        this.busy.set(false);
        this.alert(errorText, extractApiErrorMessage(err, errorText));
        this.refreshCatalog();
      },
    });
  }

  private refreshCatalog(): void {
    this.catalog.load(true);
    this.catalog.loadProducts({ all: true, refresh: true });
    this.catalog.loadAllProducts(true);
  }

  private alert(title: string, message: string): void {
    this.formDialogs
      .openConfirm({
        title,
        message,
        confirmLabel: 'Entendido',
        alertOnly: true,
      })
      .subscribe();
  }

  private directCount(category: Category): number {
    return countProductsInCategories(this.products(), new Set([category.id]));
  }

  private productsText(count: number): string {
    return count === 1 ? '1 producto' : `${count} productos`;
  }

  private find(id: string | null): Category | undefined {
    return this.categories().find((c) => c.id === id);
  }
}
