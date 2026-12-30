import { Injectable } from '@nestjs/common';
import { PhotoBackground } from '../../common/interfaces';
import { removeFromCollection } from '../store-collection.util';
import { StoreService } from '../store.service';

@Injectable()
export class PhotoBackgroundRepository {
  constructor(private readonly store: StoreService) {}

  /** En el orden en que se cargaron. */
  findAll(): PhotoBackground[] {
    return this.store.photoBackgrounds;
  }

  findById(id: string): PhotoBackground | undefined {
    return this.store.photoBackgrounds.find((item) => item.id === id);
  }

  findByUrl(url: string): PhotoBackground | undefined {
    return this.store.photoBackgrounds.find((item) => item.url === url);
  }

  create(data: Omit<PhotoBackground, 'id' | 'createdAt'>): PhotoBackground {
    const background: PhotoBackground = {
      id: this.store.nextId('bg', this.store.photoBackgrounds),
      ...data,
      createdAt: new Date().toISOString(),
    };
    this.store.photoBackgrounds.push(background);
    return background;
  }

  remove(id: string): boolean {
    return removeFromCollection(this.store.photoBackgrounds, id);
  }
}
