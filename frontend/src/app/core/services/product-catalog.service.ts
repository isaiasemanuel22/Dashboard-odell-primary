import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Product } from '../models';
import { CatalogFacade } from '../../store/catalog/catalog.facade';

@Injectable({ providedIn: 'root' })
export class ProductCatalogService {
  private readonly catalogFacade = inject(CatalogFacade);

  loadProducts(options: { all?: boolean; refresh?: boolean } = {}): void {
    this.catalogFacade.loadProducts(options);
  }

  /** Catálogo completo (incluye no publicados) para formularios y pickers. */
  getAllProducts(refresh = false): Observable<Product[]> {
    return this.catalogFacade.getAllProductsOnce(refresh);
  }

  remove(id: string): void {
    this.catalogFacade.removeProduct(id);
  }
}
