import { Injectable, inject } from '@angular/core';
import { Category } from '../models';
import { CatalogFacade } from '../../store/catalog/catalog.facade';

@Injectable({ providedIn: 'root' })
export class CategoryCatalogService {
  private readonly catalogFacade = inject(CatalogFacade);

  upsert(category: Category): void {
    this.catalogFacade.upsertCategory(category);
  }

  remove(id: string): void {
    this.catalogFacade.removeCategory(id);
  }
}
