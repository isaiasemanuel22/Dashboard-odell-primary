import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';

const API_URL = 'https://api.tiendanube.com/2025-03';
const TIMEOUT_MS = 10_000;
const PER_PAGE = 200;
const MAX_PAGES = 50;
const RETRY_DEFAULT_MS = 1_000;
const RETRY_MAX_MS = 5_000;

/** Texto por idioma, como lo devuelve la API: `{ es: "…" }`. */
export type TiendanubeText = Record<string, string | null>;

export interface TiendanubeStore {
  name?: TiendanubeText;
  main_language?: string;
  main_currency?: string;
}

export interface TiendanubeVariant {
  id: number;
  price?: string | null;
  promotional_price?: string | null;
  sku?: string | null;
  stock?: number | null;
  values?: TiendanubeText[];
}

export interface TiendanubeImage {
  src?: string | null;
  position?: number;
}

export interface TiendanubeProduct {
  id: number;
  name?: TiendanubeText;
  published?: boolean;
  variants?: TiendanubeVariant[];
  description?: TiendanubeText;
  images?: TiendanubeImage[];
  categories?: TiendanubeCategory[];
}

export interface TiendanubeCategory {
  id?: number;
  name?: TiendanubeText;
  /** Id de la categoría madre; null o 0 en las principales. */
  parent?: number | null;
}

/** Falla de la tienda. El mensaje es propio: nunca lleva el token ni el cuerpo. */
export class TiendanubeError extends Error {
  constructor(readonly status: number | null) {
    super(errorMessage(status));
    this.name = 'TiendanubeError';
  }
}

function errorMessage(status: number | null): string {
  switch (status) {
    case null:
      return 'Tiendanube no respondió. Probá de nuevo en un momento.';
    case 401:
      return 'El token de Tiendanube no es válido o fue revocado. Generá uno nuevo y actualizá la configuración.';
    case 403:
      return 'El token de Tiendanube no tiene permiso para leer estos datos. Revisá los permisos de la aplicación.';
    case 404:
      return 'No se encontró la tienda en Tiendanube. Revisá el número de tienda.';
    case 429:
      return 'Tiendanube está limitando las consultas. Probá de nuevo en unos segundos.';
    default:
      return `Tiendanube respondió con un error (${status}).`;
  }
}

/** Cliente de SOLO LECTURA de la API de Tiendanube (§29.6): solo hace GET. */
@Injectable()
export class TiendanubeClient {
  constructor(private readonly config: AppConfigService) {}

  async getStore(): Promise<TiendanubeStore> {
    const { response, data } = await this.get('/store');
    if (!isObject(data)) throw new TiendanubeError(response.status);
    return data;
  }

  /** Consulta mínima para comprobar que el token puede leer productos. */
  async checkProductsAccess(): Promise<void> {
    const { response, data } = await this.get('/products?per_page=1');
    if (!Array.isArray(data)) throw new TiendanubeError(response.status);
  }

  listProducts(): Promise<TiendanubeProduct[]> {
    return this.listAll<TiendanubeProduct>(
      'products',
      'La tienda tiene demasiados productos para compararlos de una vez.',
    );
  }

  listCategories(): Promise<TiendanubeCategory[]> {
    return this.listAll<TiendanubeCategory>(
      'categories',
      'La tienda tiene demasiadas categorías para copiarlas de una vez.',
    );
  }

  private async listAll<T>(resource: string, tooMany: string): Promise<T[]> {
    const items: T[] = [];
    let page = 1;
    for (let request = 0; request < MAX_PAGES; request++) {
      let result: { response: Response; data: unknown };
      try {
        result = await this.get(
          `/${resource}?page=${page}&per_page=${PER_PAGE}`,
        );
      } catch (error) {
        // Pasada la última página puede contestar 404: es el fin.
        if (
          page > 1 &&
          error instanceof TiendanubeError &&
          error.status === 404
        ) {
          return items;
        }
        throw error;
      }
      const { response, data } = result;
      if (!Array.isArray(data)) throw new TiendanubeError(response.status);
      items.push(...(data as T[]));
      const next = nextPage(response, page, data.length, items.length);
      if (next === null) return items;
      page = next;
    }
    // Mejor fallar que trabajar con un listado recortado.
    throw new Error(tooMany);
  }

  private async get(
    path: string,
    retry = true,
  ): Promise<{ response: Response; data: unknown }> {
    let response: Response;
    try {
      response = await fetch(
        `${API_URL}/${this.config.tiendanubeStoreId}${path}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.config.tiendanubeAccessToken ?? ''}`,
            'User-Agent': this.config.tiendanubeUserAgent,
          },
          // El token no sale de este host.
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
    } catch {
      // El error original puede incluir los headers: no se propaga.
      throw new TiendanubeError(null);
    }
    if (response.status === 429 && retry) {
      await new Promise((resolve) => setTimeout(resolve, retryDelay(response)));
      return this.get(path, false);
    }
    if (!response.ok) throw new TiendanubeError(response.status);
    const data: unknown = await response.json().catch(() => null);
    return { response, data };
  }
}

function isObject(value: unknown): value is object {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Espera indicada por `x-rate-limit-reset` (ms), acotada. */
function retryDelay(response: Response): number {
  const reset = Number(response.headers.get('x-rate-limit-reset'));
  if (!Number.isFinite(reset) || reset <= 0) return RETRY_DEFAULT_MS;
  return Math.min(reset, RETRY_MAX_MS);
}

/**
 * Página siguiente según `Link` o `x-total-count`; null si no hay más. Del
 * `Link` solo se toma el número de página, nunca la URL.
 */
function nextPage(
  response: Response,
  page: number,
  received: number,
  total: number,
): number | null {
  if (received === 0) return null;
  const link = response.headers.get('link');
  if (link) {
    const next = /<([^>]*)>\s*;\s*rel="?next"?/.exec(link);
    if (!next) return null;
    const number = Number(/[?&]page=(\d+)/.exec(next[1])?.[1]);
    return number > page ? number : page + 1;
  }
  const count = response.headers.get('x-total-count');
  if (count !== null) return total < Number(count) ? page + 1 : null;
  return received < PER_PAGE ? null : page + 1;
}
