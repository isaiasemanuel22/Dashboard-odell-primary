import {
  Characteristic,
  OrderLineDraft,
  Product,
  ServiceType,
} from '../../../core/models';
import {
  buildOrderItems,
  lineFromOrderItem,
  orderLinesFromSaleCart,
} from '../../../shared/utils/order.helpers';
import { lineDisplayName } from '../../../shared/utils/product-variants.util';
import {
  orderLineVariantStatuses,
  variantMissingReasons,
} from './order-form-variants.util';

const characteristics = [
  {
    id: 'talle',
    name: 'Talle',
    chosenOnSale: true,
    options: [
      { id: 'm', label: 'M' },
      { id: 'l', label: 'L' },
    ],
  },
] as Characteristic[];
const products = [
  {
    id: 'p1',
    name: 'Remera',
    price: 100,
    characteristics: [
      { characteristicId: 'talle', optionIds: ['m', 'l'], separatesStock: true },
    ],
    variantStock: [
      { options: [{ characteristicId: 'talle', optionId: 'm' }], quantity: 2 },
    ],
  },
] as unknown as Product[];
const size = (optionId: string) => [{ characteristicId: 'talle', optionId }];
const line = (extra: Partial<OrderLineDraft>): OrderLineDraft => ({
  serviceType: ServiceType.ESTAMPADO,
  productId: 'p1',
  quantity: 1,
  unitPrice: 100,
  ...extra,
});
const catalog = { supplies: [], characteristics, colors: [] };

describe('características en las líneas del pedido', () => {
  it('pide lo que falta, salvo en una línea vieja sin elección', () => {
    expect(
      variantMissingReasons(
        [
          line({ characteristics: size('m') }),
          line({}),
          line({ characteristicsOptional: true }),
        ],
        products,
        characteristics,
      ),
    ).toEqual(['talle de la línea 2']);
  });

  it('dos talles tienen stock aparte y el mismo talle se descuenta', () => {
    const statuses = orderLineVariantStatuses(
      [
        line({ characteristics: size('m') }),
        line({ characteristics: size('l') }),
        line({ characteristics: size('m'), quantity: 2 }),
        line({}),
      ],
      products,
      catalog,
    );
    expect(statuses.map((item) => item?.stock)).toEqual([
      'En stock: 2 disponibles',
      'Sin stock disponible: se va a producir.',
      'Disponible 1: faltan 1 por producir.',
      'Elegí talle para ver el stock',
    ]);
  });

  it('editar conserva lo elegido y manda solo los ids', () => {
    const saved = {
      serviceType: ServiceType.ESTAMPADO,
      productId: 'p1',
      productName: 'Remera',
      quantity: 1,
      unitPrice: 100,
      characteristics: [{ ...size('m')[0], name: 'Talle', label: 'M' }],
    };
    expect(lineDisplayName(saved)).toBe('Remera · M');
    expect(
      buildOrderItems([lineFromOrderItem(saved)], products)[0].characteristics,
    ).toEqual(size('m'));
  });

  it('el pedido desde el carrito trae la elección', () => {
    expect(
      orderLinesFromSaleCart(
        [
          {
            productId: 'p1',
            quantity: 1,
            unitPrice: 100,
            characteristics: size('l'),
          },
        ],
        products,
      )[0].characteristics,
    ).toEqual(size('l'));
  });
});

describe('stock entre líneas del mismo pedido', () => {
  it('la misma M Negro en dos telas comparte el stock', () => {
    const option = (characteristicId: string, optionId: string) => ({
      characteristicId,
      optionId,
    });
    const characteristics = [
      {
        id: 'talle',
        name: 'Talle',
        chosenOnSale: true,
        options: [{ id: 'm', label: 'M' }],
      },
      {
        id: 'tela',
        name: 'Tela',
        chosenOnSale: true,
        options: [
          { id: 'a', label: 'Peinado' },
          { id: 'b', label: 'Algodón' },
        ],
      },
    ] as Characteristic[];
    const products = [
      {
        id: 'p1',
        name: 'Remera',
        price: 100,
        characteristics: [
          { characteristicId: 'talle', optionIds: ['m'], separatesStock: true },
          {
            characteristicId: 'tela',
            optionIds: ['a', 'b'],
            separatesStock: false,
          },
          {
            characteristicId: 'color',
            optionIds: ['neg'],
            separatesStock: true,
          },
        ],
        variantStock: [
          {
            options: [option('talle', 'm'), option('color', 'neg')],
            quantity: 1,
          },
        ],
      },
    ] as unknown as Product[];
    const line = (tela: string): OrderLineDraft => ({
      serviceType: ServiceType.ESTAMPADO,
      productId: 'p1',
      quantity: 1,
      unitPrice: 100,
      characteristics: [
        option('talle', 'm'),
        option('tela', tela),
        option('color', 'neg'),
      ],
    });

    expect(
      orderLineVariantStatuses([line('a'), line('b')], products, {
        supplies: [],
        characteristics,
        colors: [{ id: 'neg', name: 'Negro', hex: '#000' }],
      }).map((status) => status?.stock),
    ).toEqual([
      'En stock: 1 disponible',
      'Sin stock disponible: se va a producir.',
    ]);
  });
});
