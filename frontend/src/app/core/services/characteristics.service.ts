import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, filter, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Characteristic, CharacteristicPayload } from '../models';

/**
 * Catálogo de características (§31). Guarda la última lista para que todas las
 * pantallas vean al instante lo que se crea o cambia desde cualquiera.
 */
@Injectable({ providedIn: 'root' })
export class CharacteristicsService {
  private readonly baseUrl = `${environment.apiUrl}/characteristics`;
  private readonly http = inject(HttpClient);
  private readonly items$ = new BehaviorSubject<Characteristic[] | null>(null);

  watch(): Observable<Characteristic[]> {
    return this.items$.pipe(
      filter((items): items is Characteristic[] => items !== null),
    );
  }

  refresh(): Observable<Characteristic[]> {
    return this.http
      .get<Characteristic[]>(this.baseUrl)
      .pipe(tap((items) => this.items$.next(items)));
  }

  /** Para el tiempo real: solo recarga si alguna pantalla ya la pidió. */
  refreshIfLoaded(): void {
    if (!this.items$.value) return;
    this.refresh().subscribe({ error: () => undefined });
  }

  create(data: CharacteristicPayload): Observable<Characteristic> {
    return this.http
      .post<Characteristic>(this.baseUrl, data)
      .pipe(tap((item) => this.upsert(item)));
  }

  update(
    id: string,
    data: Partial<CharacteristicPayload>,
  ): Observable<Characteristic> {
    return this.http
      .patch<Characteristic>(`${this.baseUrl}/${id}`, data)
      .pipe(tap((item) => this.upsert(item)));
  }

  delete(id: string): Observable<unknown> {
    return this.http
      .delete(`${this.baseUrl}/${id}`)
      .pipe(
        tap(() =>
          this.items$.next(
            (this.items$.value ?? []).filter((item) => item.id !== id),
          ),
        ),
      );
  }

  private upsert(item: Characteristic): void {
    const items = this.items$.value ?? [];
    this.items$.next(
      items.some((entry) => entry.id === item.id)
        ? items.map((entry) => (entry.id === item.id ? item : entry))
        : [...items, item],
    );
  }
}
