import { Prisma } from '@prisma/client';
import { Characteristic } from '../../common/interfaces';
import { fromJson, toInputJson } from '../../prisma/json.util';

export function mapCharacteristicFromDb(row: {
  id: string;
  name: string;
  options: Prisma.JsonValue;
  forSupplies: boolean;
  forProducts: boolean;
  chosenOnSale: boolean;
  createdAt: Date;
}): Characteristic {
  return {
    id: row.id,
    name: row.name,
    options: fromJson<Characteristic['options']>(row.options) ?? [],
    forSupplies: row.forSupplies,
    forProducts: row.forProducts,
    chosenOnSale: row.chosenOnSale,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapCharacteristicToDb(characteristic: Characteristic) {
  return {
    id: characteristic.id,
    name: characteristic.name,
    options: toInputJson(characteristic.options),
    forSupplies: characteristic.forSupplies,
    forProducts: characteristic.forProducts,
    chosenOnSale: characteristic.chosenOnSale,
    createdAt: new Date(characteristic.createdAt),
  };
}
