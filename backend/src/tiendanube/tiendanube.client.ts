import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';

const API_URL = 'https://api.tiendanube.com/2025-03';
const TIMEOUT_MS = 10_000;
const WRITE_TIMEOUT_MS = 30_000;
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
  id?: number;
  src?: string | null;
  position?: number;
}

export interface TiendanubeProduct {
  id: number;
  name?: TiendanubeText;
  published?: boolean;
  /** Nombre de cada valor de `variants[].values`, en el mismo orden. */
  attributes?: TiendanubeText[];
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

export interface TiendanubeVariantInput {
  price?: string;
  /** Vacío quita la promoción; con null la tienda la deja como estaba. */
  promotional_price?: string;
  stock?: number;
  /** Solo para «sin límite»: un `stock` vacío la tienda lo toma como 0. */
  inventory_levels?: { stock: '' }[];
}

export interface TiendanubeNewVariant extends TiendanubeVariantInput {
  /** Un valor por atributo del producto, en el mismo orden. */
  values?: TiendanubeText[];
}

export interface TiendanubeProductInput {
  name?: TiendanubeText;
  description?: TiendanubeText;
  published?: boolean;
}

export interface TiendanubeNewProduct extends TiendanubeProductInput {
  images?: { src: string }[];
  categories?: number[];
  /** «Talle», «Color»… hasta 3. */
  attributes?: TiendanubeText[];
  variants: TiendanubeNewVariant[];
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Falla de la tienda. El mensaje es propio: nunca lleva el token ni el cuerpo. */
export class TiendanubeError extends Error {
  constructor(
    readonly status: number | null,
    message = errorMessage(status),
  ) {
    super(message);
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

async function failure(
  response: Response,
  method: Method,
  path: string,
): Promise<TiendanubeError> {
  const { status } = response;
  if (status === 404 && /^\/products\/\d+/.test(path)) {
    return new TiendanubeError(status, 'El producto ya no está en la tienda.');
  }
  if (status === 403 && method !== 'GET') {
    return new TiendanubeError(
      status,
      'El token de Tiendanube no tiene permiso para modificar productos. Generá uno con permiso para editar productos y actualizá la configuración.',
    );
  }
  if (status === 422) {
    const body: unknown = await response.json().catch(() => null);
    // Solo los nombres de los campos, nunca lo que dice el cuerpo.
    const fields = Object.entries(isObject(body) ? body : {}).flatMap(
      ([key, value]) =>
        Array.isArray(value) && /^[a-z][a-z0-9_.]{0,39}$/i.test(key)
          ? [key]
          : [],
    );
    const detail = fields.length ? ` Revisá: ${fields.join(', ')}.` : '';
    return new TiendanubeError(
      status,
      `Tiendanube rechazó los datos del producto.${detail}`,
    );
  }
  return new TiendanubeError(status);
}

/**
 * Cliente de la API de Tiendanube (§29.6). Las escrituras solo las usa la
 * publicación producto por producto.
 */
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

  async getProduct(id: number): Promise<TiendanubeProduct> {
    return this.entity(await this.request('GET', `/products/${id}`));
  }

  async createProduct(body: TiendanubeNewProduct): Promise<TiendanubeProduct> {
    return this.entity(await this.request('POST', '/products', body));
  }

  async updateProduct(id: number, body: TiendanubeProductInput): Promise<void> {
    await this.request('PUT', `/products/${id}`, body);
  }

  /** Una sola variante: el PUT de /variants (plural) borraría las demás. */
  async updateVariant(
    productId: number,
    variantId: number,
    body: TiendanubeVariantInput,
  ): Promise<void> {
    const path = `/products/${productId}/variants/${variantId}`;
    await this.request('PUT', path, body);
  }

  /** Varias a la vez. Es PATCH: las que no se nombran quedan como están. */
  async updateVariants(
    productId: number,
    variants: (TiendanubeVariantInput & { id: number })[],
  ): Promise<void> {
    await this.request('PATCH', `/products/${productId}/variants`, variants);
  }

  async addVariant(
    productId: number,
    body: TiendanubeNewVariant,
  ): Promise<TiendanubeVariant> {
    const path = `/products/${productId}/variants`;
    return this.entity(await this.request('POST', path, body));
  }

  async addImage(
    productId: number,
    src: string,
  ): Promise<TiendanubeImage & { id: number }> {
    const path = `/products/${productId}/images`;
    return this.entity(await this.request('POST', path, { src }));
  }

  async moveImage(
    productId: number,
    imageId: number,
    position: number,
  ): Promise<void> {
    const path = `/products/${productId}/images/${imageId}`;
    await this.request('PUT', path, { position });
  }

  async deleteImage(productId: number, imageId: number): Promise<void> {
    await this.request('DELETE', `/products/${productId}/images/${imageId}`);
  }

  /** Respuesta de una escritura o lectura de un solo recurso, con su id. */
  private entity<T>(result: { response: Response; data: unknown }): T {
    const { response, data } = result;
    if (!isObject(data) || typeof (data as { id?: unknown }).id !== 'number') {
      throw new TiendanubeError(response.status);
    }
    return data as T;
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

  private get(path: string): Promise<{ response: Response; data: unknown }> {
    return this.request('GET', path);
  }

  private async request(
    method: Method,
    path: string,
    body?: unknown,
    retry = true,
  ): Promise<{ response: Response; data: unknown }> {
    let response: Response;
    try {
      response = await fetch(
        `${API_URL}/${this.config.tiendanubeStoreId}${path}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${this.config.tiendanubeAccessToken ?? ''}`,
            'User-Agent': this.config.tiendanubeUserAgent,
            ...(body === undefined
              ? {}
              : { 'Content-Type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          // El token no sale de este host.
          redirect: 'error',
          signal: AbortSignal.timeout(
            method === 'GET' ? TIMEOUT_MS : WRITE_TIMEOUT_MS,
          ),
        },
      );
    } catch {
      // El error original puede incluir los headers: no se propaga. Una
      // escritura no se reintenta: pudo haber llegado.
      throw new TiendanubeError(null);
    }
    // Con 429 la tienda no hizo nada: se puede repetir, también una escritura.
    if (response.status === 429 && retry) {
      await new Promise((resolve) => setTimeout(resolve, retryDelay(response)));
      return this.request(method, path, body, false);
    }
    if (!response.ok) throw await failure(response, method, path);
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
