import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { URL_ERROR, openPhotoUrl, photoFromBlob } from './photo-files.util';

/** El depósito de las fotos subidas: no responde con CORS. */
const STORAGE_PREFIX = 'https://firebasestorage.googleapis.com/';

/**
 * Abre una foto para leer sus píxeles. Las guardadas se piden a nuestra API (con
 * el token de la sesión); lo local (`/logo.png`, `blob:`, `data:`) va directo.
 */
@Injectable({ providedIn: 'root' })
export class PhotoUrlService {
  private readonly http = inject(HttpClient);

  async open(url: string): Promise<ImageBitmap> {
    if (!url.startsWith(STORAGE_PREFIX)) return openPhotoUrl(url);
    try {
      const blob = await firstValueFrom(
        this.http.get(`${environment.apiUrl}/upload/image`, {
          params: new HttpParams().set('url', url),
          responseType: 'blob',
        }),
      );
      return await photoFromBlob(blob);
    } catch {
      throw new Error(URL_ERROR);
    }
  }
}
