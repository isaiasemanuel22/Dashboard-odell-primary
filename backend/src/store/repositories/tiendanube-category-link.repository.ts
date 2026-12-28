import { Injectable } from '@nestjs/common';
import { TiendanubeCategoryLink } from '../../common/interfaces';
import { replaceInCollection } from '../store-collection.util';
import { StoreService } from '../store.service';

@Injectable()
export class TiendanubeCategoryLinkRepository {
  constructor(private readonly store: StoreService) {}

  findAll(): TiendanubeCategoryLink[] {
    return this.store.tiendanubeCategoryLinks;
  }

  save(link: TiendanubeCategoryLink): void {
    replaceInCollection(this.store.tiendanubeCategoryLinks, link.id, link);
  }

  /** `null` = la categoría se borró en Odell: no se vuelve a crear (§29.6). */
  repoint(categoryId: string, targetId: string | null): void {
    for (const link of this.findAll()) {
      if (link.categoryId === categoryId) link.categoryId = targetId;
    }
  }
}
