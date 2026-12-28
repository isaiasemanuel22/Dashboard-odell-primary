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

/** Solo lectura: en esta etapa no se modifica la tienda ni los productos. */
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
}
