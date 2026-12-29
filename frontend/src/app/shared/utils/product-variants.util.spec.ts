import { Characteristic, ColorConfig, Product } from '../../core/models';
import {
  autoSelection,
  hasPriceRange,
  hasVariants,
  missingSelection,
  saleCharacteristics,
  selectionLabel,
  variantAvailable,
  variantMinPrice,
  variantPrice,
} from './product-variants.util';

const characteristic = (
  id: string,
  name: string,
  labels: string[],
  chosenOnSale = true,
): Characteristic => ({
  id,
  name,
  options: labels.map((label) => ({ id: label.toLowerCase(), label })),
  forSupplies: true,
  forProducts: true,
  chosenOnSale,
  createdAt: '',
  usedOptionIds: [],
  suppliesCount: 0,
  productsCount: 0,
});

const catalog = [
  characteristic('talle', 'Talle', ['S', 'M', 'XL']),
  characteristic('tela', 'Tela', ['Peinado']),
  characteristic('club', 'Club', ['Boca'], false),
];

const colors = [
  { id: 'negro', name: 'Negro', hex: '#000000' },
  { id: 'blanco', name: 'Blanco', hex: '#ffffff' },
] as ColorConfig[];

const product = {
  price: 100,
  stock: 3,
  characteristics: [
    { characteristicId: 'color', optionIds: ['negro'], separatesStock: true },
    { characteristicId: 'tela', optionIds: ['peinado'], separatesStock: false },
    { characteristicId: 'talle', optionIds: ['xl', 'm'], separatesStock: true },
    { characteristicId: 'club', optionIds: ['boca'], separatesStock: false },
  ],
  variantPrices: [
    { options: [{ characteristicId: 'talle', optionIds: ['xl'] }], price: 130 },
    { options: [{ characteristicId: 'color', optionIds: ['negro'] }], price: 120 },
    {
      options: [
        { characteristicId: 'talle', optionIds: ['xl'] },
        { characteristicId: 'color', optionIds: ['negro'] },
      ],
      price: 150,
    },
  ],
  variantAvailability: [
    {
      options: [
        { characteristicId: 'color', optionId: 'negro' },
        { characteristicId: 'talle', optionId: 'm' },
      ],
      physical: 3,
      reserved: 1,
      available: 2,
    },
    {
      options: [
        { characteristicId: 'color', optionId: 'negro' },
        { characteristicId: 'talle', optionId: 'xl' },
      ],
      physical: 1,
      reserved: 0,
      available: 1,
    },
  ],
} as unknown as Product;

const ref = (characteristicId: string, optionId: string) => ({
  characteristicId,
  optionId,
});

describe('product-variants.util (§31)', () => {
  it('sabe si el producto tiene características', () => {
    expect(hasVariants(product)).toBeTrue();
    expect(hasVariants({})).toBeFalse();
    expect(hasVariants({ characteristics: [] })).toBeFalse();
  });

  it('lista lo que se elige en orden de Ajustes, sin las que solo informan', () => {
    const list = saleCharacteristics(product, catalog, colors);
    expect(list.map((item) => item.name)).toEqual(['Talle', 'Tela', 'Color']);
    expect(list[0].options.map((option) => option.label)).toEqual(['M', 'XL']);
    expect(list[2].options).toEqual([{ id: 'negro', label: 'Negro' }]);
  });

  it('el precio es el de la excepción más específica que coincide', () => {
    expect(variantPrice(product, [ref('talle', 'm')])).toBe(100);
    expect(variantPrice(product, [ref('talle', 'xl')])).toBe(130);
    expect(
      variantPrice(product, [ref('talle', 'xl'), ref('color', 'negro')]),
    ).toBe(150);
  });

  it('en empate gana la primera', () => {
    const tied = {
      price: 100,
      variantPrices: [product.variantPrices![0], product.variantPrices![1]],
    };
    expect(
      variantPrice(tied, [ref('color', 'negro'), ref('talle', 'xl')]),
    ).toBe(130);
  });

  it('informa el menor precio y si hay distintos', () => {
    expect(variantMinPrice(product)).toBe(100);
    expect(hasPriceRange(product)).toBeTrue();
    expect(hasPriceRange({ price: 100 })).toBeFalse();
  });

  it('el disponible sale de las celdas que coinciden', () => {
    expect(
      variantAvailable(product, [ref('talle', 'm'), ref('color', 'negro')]),
    ).toBe(2);
    expect(variantAvailable(product, [ref('color', 'negro')])).toBe(3);
    expect(variantAvailable(product, [ref('talle', 's')])).toBe(0);
    expect(variantAvailable({ stock: 3 } as Product, [])).toBe(3);
  });

  it('dice qué falta y completa las de una sola opción', () => {
    expect(missingSelection(product, [], catalog)).toEqual([
      'Talle',
      'Tela',
      'Color',
    ]);
    const auto = autoSelection(product, [ref('club', 'boca')], catalog);
    expect(auto).toEqual([ref('tela', 'peinado'), ref('color', 'negro')]);
    expect(missingSelection(product, auto, catalog)).toEqual(['Talle']);
  });

  it('arma la etiqueta en orden de Ajustes', () => {
    expect(
      selectionLabel(
        [ref('color', 'negro'), ref('talle', 'm')],
        catalog,
        colors,
      ),
    ).toBe('M · Negro');
  });
});
