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
  /** `detail`: talles y colores, si tiene. */
  missing: (TiendanubeStoreProduct & { detail?: string })[];
  /** Ya están en Odell y falta vincularlos. */
  toLink: (TiendanubeStoreProduct & { productId: string })[];
  notImportable: (TiendanubeStoreProduct & { message: string })[];
  /** Nombres de las categorías de la tienda que se van a copiar. */
  categoriesToCopy?: string[];
  /** Productos de Odell que van a recibir categoría. */
  toCategorize?: { productId: string; name: string }[];
  /** Talles y colores que se suman a Ajustes. */
  optionsToAdd?: string[];
}

export interface TiendanubeImportResult {
  importedAt: string;
  created: { productId: string; name: string }[];
  linked: { productId: string; name: string }[];
  skipped: (TiendanubeStoreProduct & {
    reason: 'variants' | 'ambiguous' | 'deleted' | 'error';
    message: string;
  })[];
  categoriesCreated?: string[];
  categorized?: { productId: string; name: string }[];
  optionsAdded?: string[];
}

export interface TiendanubePublication {
  productId: string;
  storeProductId: number;
  /** Visible en la tienda (no es el «Publicado» de Odell). */
  published: boolean;
}

export interface TiendanubeProductsState {
  configured: boolean;
  products: TiendanubePublication[];
}

/** Lo que cambiaría «Actualizar» en la tienda. */
export interface TiendanubeProductPreview {
  inStore: boolean;
  published: boolean | null;
  blockedReason: string | null;
  warnings: string[];
  changes: { field: string; label: string; from: string; to: string }[];
  /**
   * Stock 0 en Odell: hay que elegir. `current`: lo que tiene hoy la tienda.
   * `options`: los talles o colores en 0, si no es todo el producto.
   */
  stockChoice: { current: string | null; options?: string[] } | null;
}

/**
 * Importar crea productos y categorías en Odell; publicar, despublicar y
 * actualizar modifican la tienda (§29.6).
 */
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

  productsState(): Observable<TiendanubeProductsState> {
    return this.http.get<TiendanubeProductsState>(
      `${this.baseUrl}/products/state`,
    );
  }

  productPreview(productId: string): Observable<TiendanubeProductPreview> {
    return this.http.get<TiendanubeProductPreview>(
      `${this.productUrl(productId)}/preview`,
    );
  }

  /** `unlimitedStock`: lo elegido cuando en Odell el stock es 0. */
  publishProduct(
    productId: string,
    unlimitedStock?: boolean,
  ): Observable<TiendanubePublication> {
    return this.productAction(productId, 'publish', { unlimitedStock });
  }

  unpublishProduct(productId: string): Observable<TiendanubePublication> {
    return this.productAction(productId, 'unpublish');
  }

  updateStoreProduct(
    productId: string,
    unlimitedStock?: boolean,
  ): Observable<TiendanubePublication> {
    return this.productAction(productId, 'update', { unlimitedStock });
  }

  private productAction(
    productId: string,
    action: 'publish' | 'unpublish' | 'update',
    body: { unlimitedStock?: boolean } = {},
  ): Observable<TiendanubePublication> {
    return this.http.post<TiendanubePublication>(
      `${this.productUrl(productId)}/${action}`,
      body,
    );
  }

  private productUrl(productId: string): string {
    return `${this.baseUrl}/products/${encodeURIComponent(productId)}`;
  }
}
