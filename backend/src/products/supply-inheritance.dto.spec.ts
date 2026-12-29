import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ProductCharacteristicDto } from '../common/dto/characteristic-selection.dto';
import { Characteristic } from '../common/interfaces';
import { normalizeProductVariants } from './product-variants.util';

describe('allOptions (§31)', () => {
  const entry = {
    characteristicId: 'chr-1',
    optionIds: ['opt-s'],
    separatesStock: true,
  };
  const context = {
    characteristics: [
      {
        id: 'chr-1',
        name: 'Talle',
        options: [{ id: 'opt-s', label: 'S' }],
        forProducts: true,
        chosenOnSale: true,
      } as Characteristic,
    ],
    colors: [],
  };
  const saved = (allOptions?: boolean) =>
    normalizeProductVariants(
      {
        composite: false,
        characteristics: [
          allOptions === undefined ? entry : { ...entry, allOptions },
        ],
        plainStock: 0,
      },
      context,
    ).characteristics![0];

  it('el DTO lo acepta', () => {
    const dto = plainToInstance(ProductCharacteristicDto, {
      ...entry,
      allOptions: true,
    });
    expect(
      validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }),
    ).toEqual([]);
  });

  it('se conserva al guardar y los productos viejos siguen sin él', () => {
    expect(saved(true).allOptions).toBe(true);
    expect(saved(false).allOptions).toBe(false);
    expect('allOptions' in saved()).toBe(false);
  });
});
