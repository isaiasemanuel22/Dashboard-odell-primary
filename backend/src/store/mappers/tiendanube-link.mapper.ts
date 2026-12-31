import { Prisma } from '@prisma/client';
import { TiendanubeProductLink } from '../../common/interfaces';

export function mapTiendanubeLinkFromDb(row: {
  storeProductId: string;
  storeVariantId: string | null;
  productId: string | null;
  imported: boolean;
  images?: unknown;
  createdAt: Date;
}): TiendanubeProductLink {
  return {
    id: row.storeProductId,
    variantId: row.storeVariantId,
    productId: row.productId,
    imported: row.imported,
    ...(Array.isArray(row.images) && row.images.length
      ? { images: row.images as TiendanubeProductLink['images'] }
      : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapTiendanubeLinkToDb(link: TiendanubeProductLink) {
  return {
    storeProductId: link.id,
    storeVariantId: link.variantId,
    productId: link.productId,
    imported: link.imported,
    images: link.images?.length
      ? (link.images as unknown as Prisma.InputJsonValue)
      : Prisma.DbNull,
    createdAt: new Date(link.createdAt),
  };
}
