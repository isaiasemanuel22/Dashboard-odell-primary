import { TiendanubeCategoryLink } from '../../common/interfaces';

export function mapTiendanubeCategoryLinkFromDb(row: {
  storeCategoryId: string;
  categoryId: string | null;
  createdAt: Date;
}): TiendanubeCategoryLink {
  return {
    id: row.storeCategoryId,
    categoryId: row.categoryId,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapTiendanubeCategoryLinkToDb(link: TiendanubeCategoryLink) {
  return {
    storeCategoryId: link.id,
    categoryId: link.categoryId,
    createdAt: new Date(link.createdAt),
  };
}
