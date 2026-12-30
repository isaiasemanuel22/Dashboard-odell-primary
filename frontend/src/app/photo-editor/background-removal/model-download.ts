/** Baja el modelo una sola vez y lo guarda en Cache API. */

export const MODEL_PATH = '/modelos/isnet-general-use-q8.onnx';
export const MODEL_BYTES = 44436071;
export const MODEL_CACHE = 'odell-modelo-isnet-q8-v1';

export interface ModelSource {
  url: string;
  bytes: number;
  fetchFn: (url: string) => Promise<Response>;
  cacheStorage?: CacheStorage;
  /** Nombre del caché; sin indicar, el del modelo que quita el fondo. */
  cacheName?: string;
  /** Solo se llama si hay que bajarlo. */
  onProgress?: (ratio: number) => void;
}

export async function loadModel(source: ModelSource): Promise<Uint8Array> {
  const cache = await openCache(source.cacheStorage, source.cacheName ?? MODEL_CACHE);
  const stored = await readCached(cache, source);
  if (stored) return stored;

  const bytes = await download(source);
  try {
    await cache?.put(source.url, new Response(bytes));
  } catch {
    // Sin espacio o sin permiso: se usa igual, sin guardar.
  }
  return bytes;
}

async function openCache(
  storage: CacheStorage | undefined,
  name: string,
): Promise<Cache | null> {
  try {
    return (await storage?.open(name)) ?? null;
  } catch {
    return null;
  }
}

async function readCached(
  cache: Cache | null,
  { url, bytes }: ModelSource,
): Promise<Uint8Array | null> {
  try {
    const response = await cache?.match(url);
    if (!response) return null;
    const stored = new Uint8Array(await response.arrayBuffer());
    if (stored.length === bytes) return stored;
    await cache!.delete(url);
  } catch {
    // Copia ilegible: se baja de nuevo.
  }
  return null;
}

async function download(source: ModelSource): Promise<Uint8Array> {
  source.onProgress?.(0);
  const response = await source.fetchFn(source.url);
  if (!response.ok || !response.body) throw new Error('model download failed');
  // El avance se mide contra el tamaño conocido: con gzip no hay Content-Length útil.
  const bytes = new Uint8Array(source.bytes);
  const reader = response.body.getReader();
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    // El servidor devuelve index.html para rutas que no existen: el tamaño lo delata.
    if (received + value.length > bytes.length) {
      await reader.cancel();
      throw new Error('unexpected model size');
    }
    bytes.set(value, received);
    received += value.length;
    source.onProgress?.(received / source.bytes);
  }
  if (received !== source.bytes) throw new Error('unexpected model size');
  return bytes;
}
