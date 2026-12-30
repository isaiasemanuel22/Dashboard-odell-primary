import {
  ATTACHMENT_UPLOAD_FOLDERS,
  resolveAttachmentFolder,
} from './upload.validation';

/** Carpetas donde escribe la subida (imágenes en `products/` y adjuntos). */
const UPLOAD_PREFIXES = [
  'products/',
  ...ATTACHMENT_UPLOAD_FOLDERS.map(
    (folder) => `${resolveAttachmentFolder(folder)}/`,
  ),
];

/** Forma de las URL que arma `FirebaseFileStorageService`. */
const DOWNLOAD_URL =
  /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/([^/?#]+)\/o\/([^/?#]+)(?:\?[^#]*)?$/;

/**
 * Ruta del objeto si la URL es de una subida a `bucket`; null para cualquier
 * otra (otra web, otro bucket, malformada o fuera de las carpetas de subida).
 */
export function storedObjectPath(url: unknown, bucket: string): string | null {
  if (typeof url !== 'string' || !bucket) return null;
  const match = DOWNLOAD_URL.exec(url.trim());
  if (!match || match[1] !== bucket) return null;

  let path: string;
  try {
    path = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  // Comillas, barra invertida y controles se escapan en JSON y no se podría
  // comprobar si la ruta sigue en uso.
  // eslint-disable-next-line no-control-regex
  if (/["\\\u0000-\u001f]/.test(path)) return null;
  if (path.split('/').some((part) => ['', '.', '..'].includes(part))) {
    return null;
  }
  return UPLOAD_PREFIXES.some((prefix) => path.startsWith(prefix))
    ? path
    : null;
}
