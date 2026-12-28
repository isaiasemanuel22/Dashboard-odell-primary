import { Product, TiendanubeProductLink } from '../common/interfaces';

/**
 * Devuelve el producto con la marca `costPending` al día (§29.6): vino de la
 * tienda y su costo todavía no es mayor a 0. No modifica el original.
 */
export function withCostPending(
  product: Product,
  links: TiendanubeProductLink[],
): Product {
  const pending =
    !(Number(product.cost) > 0) &&
    links.some((link) => link.imported && link.productId === product.id);
  if (!pending && product.costPending === undefined) return product;
  const marked: Product = { ...product };
  if (pending) marked.costPending = true;
  else delete marked.costPending;
  return marked;
}
