import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Category, ProductType } from '../../../core/models';
import { productTypeOptions } from '../../../shared/utils/select-options';
import {
  DbCheckboxComponent,
  DbCheckboxGroupComponent,
  DbFormComponent,
  DbFormErrorComponent,
  DbFormFooterComponent,
  DbInputComponent,
  DbButtonComponent,
} from '@general-components';
import { DbSelectComponent, DbSelectOption } from '@dashboard-form';
import {
  hasSubcategories,
  parentCandidates,
} from '../../../shared/utils/category-tree.util';

@Component({
  selector: 'app-category-form',
  standalone: true,
  imports: [
    FormsModule,
    DbFormComponent,
    DbInputComponent,
    DbCheckboxGroupComponent,
    DbCheckboxComponent,
    DbFormErrorComponent,
    DbFormFooterComponent,
    DbButtonComponent,
    DbSelectComponent,
  ],
  templateUrl: './category-form.component.html',
  styleUrl: './category-form.component.scss',
})
export class CategoryFormComponent implements OnChanges {
  @Input() loading = false;
  @Input() error = '';
  @Input() presetProductType?: ProductType;
  /** Categoría a editar; sin ella el formulario crea una nueva. */
  @Input() category: Category | null = null;
  /** Todas las categorías, para elegir «Dentro de». */
  @Input() categories: Category[] = [];
  @Input() presetParentId?: string;
  @Output() save = new EventEmitter<{
    name: string;
    productTypes: ProductType[];
    parentId: string | null;
  }>();
  @Output() cancel = new EventEmitter<void>();

  name = '';
  selectedTypes: ProductType[] = [];
  readonly typeOptions = productTypeOptions();
  /** '' = principal. */
  parentId = '';
  parentOptions: DbSelectOption[] = [];
  parentLocked = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['category'] && this.category) {
      this.name = this.category.name;
      this.selectedTypes = [...this.category.productTypes];
      this.parentId = this.category.parentId ?? '';
      this.initialSignature = this.signature();
    } else if (!this.category) {
      if (changes['presetProductType'] && this.presetProductType) {
        this.selectedTypes = [this.presetProductType];
        this.initialSignature = this.signature();
      }
      if (changes['presetParentId'] && this.presetParentId) {
        this.parentId = this.presetParentId;
        // Una subcategoría arranca con los tipos de su principal.
        const parent = this.categories.find((c) => c.id === this.parentId);
        if (parent && !this.selectedTypes.length) {
          this.selectedTypes = [...parent.productTypes];
        }
        this.initialSignature = this.signature();
      }
    }
    if (changes['categories'] || changes['category']) {
      this.refreshParentOptions();
    }
  }

  private refreshParentOptions(): void {
    this.parentLocked =
      !!this.category && hasSubcategories(this.category, this.categories);
    this.parentOptions = [
      { value: '', label: 'Ninguna (es principal)' },
      ...parentCandidates(this.category, this.categories).map((c) => ({
        value: c.id,
        label: c.name,
      })),
    ];
  }

  /** Un padre que ya no existe cuenta como «ninguna». */
  get selectedParentId(): string {
    return this.parentOptions.some((o) => o.value === this.parentId)
      ? this.parentId
      : '';
  }

  private initialSignature = this.signature();

  private signature(): string {
    return JSON.stringify([
      this.name.trim(),
      [...this.selectedTypes].sort(),
      this.parentId,
    ]);
  }

  hasUnsavedChanges(): boolean {
    return this.signature() !== this.initialSignature;
  }

  onTypeCheck(type: ProductType, checked: boolean): void {
    if (checked) {
      if (!this.selectedTypes.includes(type)) {
        this.selectedTypes = [...this.selectedTypes, type];
      }
    } else {
      this.selectedTypes = this.selectedTypes.filter((t) => t !== type);
    }
  }

  isSelected(type: ProductType): boolean {
    return this.selectedTypes.includes(type);
  }

  onSubmit(): void {
    // Enter envía el formulario: lo mismo que deshabilita el botón.
    if (this.loading || !this.name.trim() || !this.selectedTypes.length) return;
    this.save.emit({
      name: this.name.trim(),
      productTypes: this.selectedTypes,
      parentId: this.parentLocked ? null : this.selectedParentId || null,
    });
  }
}
