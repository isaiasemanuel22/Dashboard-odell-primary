import { TiendanubeProductLink } from '../../common/interfaces';

export function mapTiendanubeLinkFromDb(row: {
  storeProductId: string;
  storeVariantId: string | null;
  productId: string | null;
  imported: boolean;
  createdAt: Date;
}): TiendanubeProductLink {
  return {
    id: row.storeProductId,
    variantId: row.storeVariantId,
    productId: row.productId,
    imported: row.imported,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapTiendanubeLinkToDb(link: TiendanubeProductLink) {
  return {
    storeProductId: link.id,
    storeVariantId: link.variantId,
    productId: link.productId,
    imported: link.imported,
    createdAt: new Date(link.createdAt),
  };
}
