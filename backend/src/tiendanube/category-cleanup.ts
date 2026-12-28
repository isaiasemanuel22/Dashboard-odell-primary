import { normalizeName } from '../common/utils/normalize-name.util';

/**
 * Limpieza de la tienda al copiarla a Odell, aprobada por Isaías (§29.6).
 * Todo se compara con `cleanupKey`: sin tildes, mayúsculas ni punto final.
 */
export function cleanupKey(name: string): string {
  return normalizeName(name).replace(/[.\s]+$/, '');
}

function byKey(entries: [string, string][]): Map<string, string> {
  return new Map(entries.map(([name, value]) => [cleanupKey(name), value]));
}

/** Nombre de la tienda → nombre con el que queda en Odell. */
export const CATEGORY_RENAMES = byKey([
  ['Deco', 'Decoración'],
  ['Decoracion', 'Decoración'],
  ['colaboraciónes', 'Colaboraciones'],
  ['juegos de ingenio', 'Juegos de ingenio'],
]);

/** Categorías de la tienda que no se copian. */
export const IGNORED_CATEGORIES = new Set([cleanupKey('Herramientas')]);

/** No existe en la tienda: se crea solo si algún producto la necesita. */
export const NEW_CATEGORY = 'Accesorios';

/** Productos sin categoría en la tienda → categoría que reciben. */
export const PRODUCT_CATEGORY_FALLBACK = byKey([
  ['Articulado Serpiente cobra', 'Juguetes'],
  ['Tigre diente de sable articulado', 'Juguetes'],
  ['Pez diablo', 'Juguetes'],
  ['Tablero Sensorial.', 'Juguetes'],
  ['Tateti Multiple', 'Juegos de mesa'],
  ['Soporte plegable para celular.', NEW_CATEGORY],
  ['Soporte para celular.', NEW_CATEGORY],
  ['Llaveros', NEW_CATEGORY],
  ['Auriculares', NEW_CATEGORY],
]);

/** Productos de la tienda que no se traen. */
export const IGNORED_PRODUCTS = new Set([
  cleanupKey('Producto Prueba cybermonday'),
]);
