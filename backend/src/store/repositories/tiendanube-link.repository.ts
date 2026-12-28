import { Injectable } from '@nestjs/common';
import { TiendanubeProductLink } from '../../common/interfaces';
import { replaceInCollection } from '../store-collection.util';
import { StoreService } from '../store.service';

@Injectable()
export class TiendanubeLinkRepository {
  constructor(private readonly store: StoreService) {}

  findAll(): TiendanubeProductLink[] {
    return this.store.tiendanubeLinks;
  }

  save(link: TiendanubeProductLink): void {
    replaceInCollection(this.store.tiendanubeLinks, link.id, link);
  }
}
