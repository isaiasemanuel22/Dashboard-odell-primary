import {
  addFairLine,
  fairRemaining,
  fairSaleItems,
} from '../../pages/fairs/fair-sell/fair-cart.util';
import { saleLineStock } from '../../shared/utils/sale-variant-stock.util';
import { Product } from '../models';
import { SaleCartService } from './sale-cart.service';

const size = (optionId: string, label = optionId.toUpperCase()) => [
  { characteristicId: 'talle', optionId, label },
];
const product = {
  id: 'p1',
  name: 'Remera',
  price: 100,
  characteristics: [
    { characteristicId: 'talle', optionIds: ['m', 'l'], separatesStock: true },
  ],
  variantStock: [
    { options: [{ characteristicId: 'talle', optionId: 'm' }], quantity: 2 },
    { options: [{ characteristicId: 'talle', optionId: 'l' }], quantity: 1 },
  ],
  variantPrices: [
    { options: [{ characteristicId: 'talle', optionIds: ['l'] }], price: 150 },
  ],
} as unknown as Product;

describe('venta con características', () => {
  it('M y L son dos líneas con su precio; repetir M suma', () => {
    const cart = new SaleCartService();
    cart.addProduct(product, 1, size('m'));
    cart.addProduct(product, 1, size('l'));
    cart.addProduct(product, 1, size('m'));
    expect(cart.getLines().map((l) => [l.quantity, l.unitPrice])).toEqual([
      [2, 100],
      [1, 150],
    ]);
  });

  it('el tope es por opción y al editar devuelve lo de la venta', () => {
    const line = { productId: 'p1', quantity: 1, characteristics: size('m') };
    const input = { line, product, products: [product], cart: [line] };
    expect(saleLineStock(input)).toBe(2);
    expect(
      saleLineStock({
        ...input,
        sale: { items: [{ ...line, quantity: 3 }] },
      }),
    ).toBe(5);
  });

  it('feria: tope y cobro por opción; una línea sin elección sigue igual', () => {
    let cart = addFairLine([], 'p1', size('m'));
    cart = addFairLine(cart, 'p1', size('l'));
    expect(fairRemaining(product, size('m'), [product], cart, {})).toBe(1);
    expect(fairRemaining(product, size('l'), [product], cart, {})).toBe(0);
    expect(fairSaleItems(cart, [product]).map((i) => i.unitPrice)).toEqual([
      100, 150,
    ]);
    expect(
      fairSaleItems(addFairLine([], 'p1'), [product])[0].characteristics,
    ).toBeUndefined();
  });
});
