import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Estado de la conexión con Tiendanube (§29.1). El token vive en el servidor. */
export interface TiendanubeStatus {
  connected: boolean;
  tokenConfigured: boolean;
  storeIdConfigured: boolean;
  storeId: string | null;
  storeName: string | null;
  currency: string | null;
  error: string | null;
}

export type TiendanubePriceStatus =
  | 'equal'
  | 'different'
  | 'no_price'
  | 'only_odell'
  | 'only_store'
  | 'ambiguous';

export interface TiendanubePriceRow {
  status: TiendanubePriceStatus;
  name: string;
  odellProductId: string | null;
  storeProductId: number | null;
  odellPrice: number | null;
  storePriceMin: number | null;
  storePriceMax: number | null;
  storePublished: boolean | null;
  difference: number | null;
}

export interface TiendanubePriceComparison {
  comparedAt: string;
  summary: {
    matched: number;
    different: number;
    onlyInOdell: number;
    onlyInStore: number;
    ambiguous: number;
  };
  rows: TiendanubePriceRow[];
}

export interface TiendanubeStoreProduct {
  storeProductId: number;
  name: string;
}

export interface TiendanubeMissingProducts {
  missing: TiendanubeStoreProduct[];
  /** Ya están en Odell y falta vincularlos. */
  toLink: (TiendanubeStoreProduct & { productId: string })[];
  waitingSizes: TiendanubeStoreProduct[];
  notImportable: (TiendanubeStoreProduct & { message: string })[];
  /** Nombres de las categorías de la tienda que se van a copiar. */
  categoriesToCopy?: string[];
  /** Productos de Odell que van a recibir categoría. */
  toCategorize?: { productId: string; name: string }[];
}

export interface TiendanubeImportResult {
  importedAt: string;
  created: { productId: string; name: string }[];
  linked: { productId: string; name: string }[];
  skipped: (TiendanubeStoreProduct & {
    reason: 'sizes' | 'ambiguous' | 'deleted' | 'error';
    message: string;
  })[];
  categoriesCreated?: string[];
  categorized?: { productId: string; name: string }[];
}

/** La tienda no se modifica (§29.6); la importación crea productos y categorías en Odell. */
@Injectable({ providedIn: 'root' })
export class TiendanubeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/tiendanube`;

  status(): Observable<TiendanubeStatus> {
    return this.http.get<TiendanubeStatus>(`${this.baseUrl}/status`);
  }

  priceComparison(): Observable<TiendanubePriceComparison> {
    return this.http.get<TiendanubePriceComparison>(
      `${this.baseUrl}/price-comparison`,
    );
  }

  missingProducts(): Observable<TiendanubeMissingProducts> {
    return this.http.get<TiendanubeMissingProducts>(
      `${this.baseUrl}/products/missing`,
    );
  }

  /** Solo administrador. */
  importProducts(): Observable<TiendanubeImportResult> {
    return this.http.post<TiendanubeImportResult>(
      `${this.baseUrl}/products/import`,
      null,
    );
  }
}
