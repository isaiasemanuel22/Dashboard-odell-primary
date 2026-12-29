import { Injectable } from '@nestjs/common';
import { Characteristic } from '../../common/interfaces';
import { normalizeName } from '../../common/utils/normalize-name.util';
import { removeFromCollection } from '../store-collection.util';
import { StoreService } from '../store.service';

@Injectable()
export class CharacteristicRepository {
  constructor(private readonly store: StoreService) {}

  findAll(): Characteristic[] {
    return this.store.characteristics;
  }

  findById(id: string): Characteristic | undefined {
    return this.store.characteristics.find((item) => item.id === id);
  }

  nameExists(name: string, excludeId?: string): boolean {
    const normalized = normalizeName(name);
    return this.store.characteristics.some(
      (item) =>
        normalizeName(item.name) === normalized && item.id !== excludeId,
    );
  }

  create(data: Omit<Characteristic, 'id' | 'createdAt'>): Characteristic {
    const characteristic: Characteristic = {
      id: this.store.nextId('chr', this.store.characteristics),
      ...data,
      createdAt: new Date().toISOString(),
    };
    this.store.characteristics.push(characteristic);
    return characteristic;
  }

  remove(id: string): boolean {
    return removeFromCollection(this.store.characteristics, id);
  }
}
