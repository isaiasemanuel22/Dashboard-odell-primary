import { ProductType, ServiceType, SupplyCategory } from '../common/enums';
import type { Product } from '../common/interfaces';
import { productToPricingInput } from '../products/product-pricing-input.util';
import {
  packagingPriceFromValue,
  supplyPriceFromValue,
} from '../products/supply-line-value.util';
import { StoreService } from '../store/store.service';
import { createEmptyState } from '../store/store.seed';
import { CostCalculatorService } from './cost-calculator.service';

describe('ganancia por ítem (§16.6)', () => {
  let store: StoreService;
  let service: CostCalculatorService;

  const addProduct = (extra: Partial<Product> & { id: string }): Product => {
    const product = {
      name: extra.id,
      type: ProductType.FDM,
      images: [],
      attachments: [],
      updatedAt: '2026-07-01T10:00:00.000Z',
      price: 5000,
      cost: 2000,
      profit: 3000,
      categoryIds: [],
      size: '',
      published: true,
      includesPieces: false,
      components: [],
      assemblyTimeHours: 0,
      ...extra,
    } as unknown as Product;
    store.products.push(product);
    store.indexProduct(product);
    return product;
  };

  beforeEach(() => {
    store = new StoreService();
    store.applyState(createEmptyState());
    store.generalSettings = {
      ...store.generalSettings,
      errorMarginPercent: 10,
      laborCostPerHour: 500,
    };
    store.supplies.push({
      id: 'sup-1',
      name: 'sup-1',
      category: SupplyCategory.PACKAGING,
      unit: 'unidad',
      quantity: 50,
      minStock: 0,
      unitPrice: 100,
      priceFromSettings: false,
      updatedAt: '2026-07-01T10:00:00.000Z',
    });
    service = new CostCalculatorService(store);
  });

  const base = { type: ProductType.FDM, grams: 0, cost: 2000 };
  const supplies = (marginPercent?: number | null) => [
    {
      id: 'l1',
      supplyId: 'sup-1',
      quantity: 10,
      ...(marginPercent !== undefined ? { marginPercent } : {}),
    },
  ];

  it('sin % guardado da exactamente lo de siempre', () => {
    const area = service.getMarginForProductType(ProductType.FDM);
    const result = service.calculateProductPricing({
      ...base,
      estampadoSupplies: supplies(),
      packagingSupplies: supplies(),
    });
    const processPrice = Math.round(2000 * (1 + area / 100));
    expect(result.price).toBe(
      processPrice +
        supplyPriceFromValue(1000, 10) +
        packagingPriceFromValue(1000),
    );
    expect(result.nonProcessPrice).toBe(
      supplyPriceFromValue(1000, 10) + packagingPriceFromValue(1000),
    );
    expect(result.processCost).toBe(2000);
    // null equivale a sin % guardado.
    expect(
      service.calculateProductPricing({
        ...base,
        processMarginPercent: null,
        estampadoSupplies: supplies(null),
        packagingSupplies: supplies(null),
      }).price,
    ).toBe(result.price);
  });

  it('insumo con ajuste: costo (valor + error) × (1 + %)', () => {
    const plain = service.calculateProductPricing({
      ...base,
      estampadoSupplies: supplies(),
    });
    const adjusted = service.calculateProductPricing({
      ...base,
      estampadoSupplies: supplies(100),
    });
    // valor 1000 + error 100 = 1100 -> × 2 = 2200 (por defecto: 2100).
    expect(adjusted.price - plain.price).toBe(2200 - 2100);
    expect(adjusted.cost).toBe(plain.cost);
  });

  it('packaging con ajuste', () => {
    const adjusted = service.calculateProductPricing({
      ...base,
      packagingSupplies: supplies(100),
    });
    const plain = service.calculateProductPricing({
      ...base,
      packagingSupplies: supplies(),
    });
    expect(adjusted.price - plain.price).toBe(2000 - 1250);
  });

  it('proceso con ajuste; precio fijo lo ignora', () => {
    const result = service.calculateProductPricing({
      ...base,
      processMarginPercent: 50,
    });
    expect(result.price).toBe(3000);
    const fixed = service.calculateProductPricing({
      ...base,
      processMarginPercent: 50,
      suggestedPrice: 9000,
      estampadoSupplies: supplies(100),
    });
    expect(fixed.price).toBe(9000);
  });

  it('pieza de combo con ajuste: costo de la pieza × (1 + %)', () => {
    addProduct({ id: 'p1', price: 5000, cost: 2000 });
    const plain = service.calculateProductPricing({
      type: ProductType.COMBO,
      components: [{ productId: 'p1', quantity: 2 }],
    });
    expect(plain.price).toBe(10000);
    const adjusted = service.calculateProductPricing({
      type: ProductType.COMBO,
      components: [{ productId: 'p1', quantity: 2, marginPercent: 100 }],
    });
    expect(adjusted.price).toBe(8000);
    expect(adjusted.cost).toBe(plain.cost);
  });

  it('productToPricingInput conserva el % del proceso y alerta de margen usa el calculado', () => {
    const product = addProduct({
      id: 'p2',
      price: 3000,
      cost: 2000,
      processMarginPercent: 50,
    });
    const input = productToPricingInput(product, store.products);
    expect(input.processMarginPercent).toBe(50);
    // Vende a su calculado: no hay diferencia contra el precio.
    expect(service.calculateProductPricing(input).price).toBe(3000);
  });

  it('diseño: costo una vez por línea; impresión por unidad (quo-32)', () => {
    const line = {
      serviceType: ServiceType.MODELADO,
      quantity: 2,
      unitPrice: 9000,
      designUnitPrice: 9000,
      unitCost: 3456,
    };
    expect(service.resolveOrderItemLineCost(line)).toBe(3456);
    expect(9000 - service.resolveOrderItemLineCost(line)).toBe(5544);
  });
});
