import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Fondo cargado por el equipo para el editor de fotos (§32). */
export interface PhotoBackground {
  id: string;
  name: string;
  url: string;
  createdAt: string;
}

/** Galería de fondos. Guarda la última lista para mostrarla al instante. */
@Injectable({ providedIn: 'root' })
export class PhotoBackgroundsService {
  private readonly baseUrl = `${environment.apiUrl}/photo-backgrounds`;
  private readonly http = inject(HttpClient);
  private readonly items$ = new BehaviorSubject<PhotoBackground[] | null>(null);

  /** El más nuevo primero; `null` hasta que llegue la primera lista. */
  readonly changes: Observable<PhotoBackground[] | null> = this.items$;

  get items(): PhotoBackground[] | null {
    return this.items$.value;
  }

  refresh(): Observable<PhotoBackground[]> {
    return this.http
      .get<PhotoBackground[]>(this.baseUrl)
      .pipe(tap((items) => this.items$.next(items)));
  }

  /** Para el tiempo real: solo recarga si el editor ya la pidió. */
  refreshIfLoaded(): void {
    if (!this.items$.value) return;
    this.refresh().subscribe({ error: () => undefined });
  }

  create(name: string, url: string): Observable<PhotoBackground> {
    return this.http.post<PhotoBackground>(this.baseUrl, { name, url }).pipe(
      tap((item) => {
        // Sin la lista cargada no se inventa una de un solo elemento.
        const items = this.items$.value;
        if (items) this.items$.next([item, ...items.filter((i) => i.id !== item.id)]);
      }),
    );
  }

  delete(id: string): Observable<unknown> {
    return this.http.delete(`${this.baseUrl}/${id}`).pipe(
      tap(() => {
        const items = this.items$.value;
        if (items) this.items$.next(items.filter((item) => item.id !== id));
      }),
    );
  }
}
