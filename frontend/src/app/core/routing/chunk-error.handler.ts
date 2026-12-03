import { NavigationError } from '@angular/router';

const CLAVE_ULTIMA_RECARGA = 'odell:recarga-por-chunk';
const ESPERA_ENTRE_RECARGAS_MS = 10_000;

// Mensajes de Chrome, Safari y Firefox cuando falla un import dinámico.
const MENSAJES_DE_CARGA = [
  'Failed to fetch dynamically imported module',
  'Importing a module script failed',
  'error loading dynamically imported module',
];

/** Indica si el error viene de no poder cargar un chunk (p. ej. tras un deploy). */
export function esErrorDeCarga(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'ChunkLoadError') return true;
  return MENSAJES_DE_CARGA.some((m) => error.message.includes(m));
}

/** Devuelve true y anota la hora si no hubo otra recarga en los últimos 10 s. */
export function puedeRecargar(storage?: Storage, ahora = Date.now()): boolean {
  try {
    // sessionStorage se lee acá adentro: acceder puede tirar SecurityError.
    storage ??= sessionStorage;
    const ultima = Number(storage.getItem(CLAVE_ULTIMA_RECARGA));
    if (ultima && ahora - ultima < ESPERA_ENTRE_RECARGAS_MS) return false;
    storage.setItem(CLAVE_ULTIMA_RECARGA, String(ahora));
    return true;
  } catch {
    // Sin sessionStorage no hay forma de cortar un bucle: no recargar.
    return false;
  }
}

/** Recarga la página en la URL destino cuando la navegación falló por un chunk viejo. */
export function recargarSiFaltaChunk(navError: NavigationError): void {
  if (esErrorDeCarga(navError.error) && puedeRecargar()) {
    window.location.assign(navError.url);
  }
}
