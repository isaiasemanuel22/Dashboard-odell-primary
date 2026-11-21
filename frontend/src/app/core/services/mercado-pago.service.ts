import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  Observable,
  ReplaySubject,
  shareReplay,
  switchMap,
  startWith,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CreateRetailSalePayload,
  MercadoPagoStatus,
  PaymentLink,
  PaymentLinkKind,
} from '../models';

/** Cobro con Mercado Pago (§29.6). */
@Injectable({ providedIn: 'root' })
export class MercadoPagoService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/mercadopago`;
  private readonly refresh$ = new ReplaySubject<void>(1);
  private readonly status$ = this.refresh$.pipe(
    startWith(undefined),
    switchMap(() => this.http.get<MercadoPagoStatus>(`${this.baseUrl}/status`)),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  /** Estado de la conexión (se comparte; `refreshStatus()` lo vuelve a pedir). */
  status(): Observable<MercadoPagoStatus> {
    return this.status$;
  }

  refreshStatus(): void {
    this.refresh$.next();
  }

  listLinks(kind: 'order' | 'quote', refId: string): Observable<PaymentLink[]> {
    return this.http.get<PaymentLink[]>(`${this.baseUrl}/links`, {
      params: { kind, refId },
    });
  }

  getLink(id: string): Observable<PaymentLink> {
    return this.http.get<PaymentLink>(`${this.baseUrl}/links/${id}`);
  }

  createLink(payload: {
    kind: Extract<PaymentLinkKind, 'order' | 'quote'>;
    refId: string;
    amount: number;
    deposit?: boolean;
  }): Observable<PaymentLink> {
    return this.http.post<PaymentLink>(`${this.baseUrl}/links`, payload);
  }

  cancelLink(id: string): Observable<PaymentLink> {
    return this.http.post<PaymentLink>(
      `${this.baseUrl}/links/${id}/cancel`,
      {},
    );
  }

  createFairQr(
    payload: Omit<
      CreateRetailSalePayload,
      'method' | 'account' | 'fee' | 'fairId'
    > & {
      fairId: string;
    },
  ): Observable<PaymentLink> {
    return this.http.post<PaymentLink>(`${this.baseUrl}/fair-qr`, payload);
  }

  /** Crea una vez la sucursal y la caja para cobrar con QR. */
  setupQr(): Observable<MercadoPagoStatus> {
    return this.http.post<MercadoPagoStatus>(`${this.baseUrl}/setup-qr`, {});
  }
}
