import type { Characteristic } from '../../../core/models';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { Store } from '@ngrx/store';
import { Product, ProductType } from '../../../core/models';
import { ProductCostCalculationService } from '../../../core/services/product-cost-calculation.service';
import { ProductPricingService } from '../../../core/services/product-pricing.service';
import { SettingsFacade } from '../../../store/settings/settings.facade';
import { ProductFormPricingFacade } from './store/product-form-pricing/product-form-pricing.facade';
import { ProductCostCalculatorService } from './services/product-cost-calculator.service';
import { ProductPayloadBuilderService } from './services/product-payload-builder.service';
import { ProductFormGroup } from './services/product-form-state-manager.service';
import { ProductFormPricingService } from './product-form-pricing.service';

function fakeForm(suggested: number | null): ProductFormGroup {
  return new FormGroup({
    type: new FormControl(ProductType.FDM),
    includesPieces: new FormControl(false),
    suggestedPrice: new FormControl(suggested),
    supplyLines: new FormControl([]),
    packagingLines: new FormControl([]),
    components: new FormControl([]),
    processMarginPercent: new FormControl(null),
  }) as unknown as ProductFormGroup;
}

const storeStub = { selectSignal: () => () => [] };

describe('E134: precio cargado distinto del calculado pasa a «Precio fijo»', () => {
  let service: ProductFormPricingService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ProductFormPricingService,
        { provide: Store, useValue: storeStub },
        { provide: ProductPricingService, useValue: { packagingValue: () => 0 } },
        {
          provide: ProductCostCalculationService,
          useValue: { supplyLinesValue: () => 0 },
        },
        { provide: ProductCostCalculatorService, useValue: {} },
        { provide: ProductPayloadBuilderService, useValue: {} },
        {
          provide: SettingsFacade,
          useValue: { peekGeneralSettings: () => null },
        },
        {
          provide: ProductFormPricingFacade,
          useValue: { setSuggestedPrice: () => undefined },
        },
      ],
    });
    service = TestBed.inject(ProductFormPricingService);
  });

  function load(storedPrice: number, calculated: number): void {
    const form = fakeForm(null);
    service.bind({
      form,
      catalogProducts: [],
      product: {
        id: 'p1',
        type: ProductType.FDM,
        price: storedPrice,
      } as unknown as Product,
    });
    service.resetFromState({
      cost: 0,
      costBreakdown: null,
      computedPrice: calculated,
      appliedMarginPercent: null,
    });
  }

  it('precio guardado distinto del calculado sin suggestedPrice abre en «Calculado»', () => {
    load(5000, 4000);
    expect(service.fixedPriceMode).toBeFalse();
    expect(service.manualUnitPrice).toBeNull();
    // El precio guardado se conserva hasta elegir «Usar precio calculado».
    expect(service.heldCatalogPrice()).toBe(5000);
  });

  it('con sugerido cargado arranca en fijo al cargar', () => {
    const form = fakeForm(3000);
    service.bind({
      form,
      catalogProducts: [],
      product: { id: 'p1', type: ProductType.FDM, price: 3000 } as unknown as Product,
    });
    service.resetFromState({
      cost: 0,
      costBreakdown: null,
      computedPrice: 2000,
      appliedMarginPercent: null,
    });
    expect(service.fixedPriceMode).toBeTrue();
    expect(service.manualUnitPrice).toBe(3000);
  });
});

describe('§16.6: costo, % y total por ítem en el formulario', () => {
  let service: ProductFormPricingService;
  let form: ProductFormGroup;
  let pricingStore: jasmine.SpyObj<ProductFormPricingFacade>;
  const unitPrices: Record<string, number> = { s1: 100, p1: 200 };
  const supplies = [
    { id: 's1', name: 'Tinta' },
    { id: 'p1', name: 'Caja' },
  ];

  function formWithLines(): ProductFormGroup {
    return new FormGroup({
      type: new FormControl(ProductType.ESTAMPADO),
      includesPieces: new FormControl(false),
      suggestedPrice: new FormControl(null),
      processMarginPercent: new FormControl<number | null>(null),
      components: new FormControl([]),
      filamentLines: new FormControl([]),
      supplyLines: new FormControl([
        { id: 'l1', supplyId: 's1', quantity: 10 },
      ]),
      packagingLines: new FormControl([
        { id: 'k1', supplyId: 'p1', quantity: 1 },
      ]),
    }) as unknown as ProductFormGroup;
  }

  beforeEach(() => {
    pricingStore = jasmine.createSpyObj('ProductFormPricingFacade', [
      'setCalculating',
      'setCostContribution',
      'clearCostContribution',
      'setCostBreakdown',
      'setComponentsPrice',
      'setAppliedMargin',
      'setSuggestedPrice',
      'setCatalogPrice',
      'setPriceAdjustments',
    ]);
    TestBed.configureTestingModule({
      providers: [
        ProductFormPricingService,
        { provide: Store, useValue: { selectSignal: () => () => supplies } },
        {
          provide: ProductPricingService,
          useValue: {
            packagingValue: () => 200,
            priceWithSupplies: () => ({ price: 5000, configuredMarginPercent: 50 }),
          },
        },
        {
          provide: ProductCostCalculationService,
          useValue: {
            supplyUnitPrice: (id: string) => unitPrices[id] ?? 0,
            supplyLinesValue: () => 1000,
          },
        },
        {
          provide: ProductCostCalculatorService,
          // Costo total: proceso 1.000 + insumos 1.100 (valor + 10 % de error) + packaging 200.
          useValue: { calculateEffectiveCost: () => 2300, calculateProfit: () => 0 },
        },
        { provide: ProductPayloadBuilderService, useValue: { buildPricingInput: () => ({}) } },
        {
          provide: SettingsFacade,
          useValue: {
            peekGeneralSettings: () => ({
              errorMarginPercent: 10,
              laborCostPerHour: 0,
              profitMargins: { estampado: 50 },
            }),
          },
        },
        { provide: ProductFormPricingFacade, useValue: pricingStore },
      ],
    });
    service = TestBed.inject(ProductFormPricingService);
    form = formWithLines();
    service.profitMargins = {
      impresion_3d: 40,
      diseno_grafico: 50,
      modelado: 50,
      estampado: 50,
    };
    service.bind({ form, catalogProducts: [], product: null });
  });

  it('sin ajustes: cada ítem con su regla y el total es la fórmula de siempre', () => {
    const table = service.priceItems();
    const byKind = (kind: string) => table.rows.find((r) => r.kind === kind)!;
    expect(byKind('supply').cost).toBe(1100);
    expect(byKind('supply').total).toBe(2100);
    expect(byKind('packaging').cost).toBe(200);
    expect(byKind('packaging').total).toBe(250);
    expect(byKind('process').cost).toBe(1000);
    expect(byKind('process').percent).toBe(50);
    expect(byKind('process').total).toBe(1500);
    expect(table.total).toBe(1500 + 2100 + 250);
    expect(service.hasPriceAdjustments).toBeFalse();
  });

  it('el insumo dice «todos los talles» salvo que sea «solo» uno (§31)', () => {
    const talle = {
      id: 'talle',
      name: 'Talle',
      options: [{ id: 'l', label: 'L' }],
      forProducts: true,
      chosenOnSale: true,
    } as unknown as Characteristic;
    const remera = {
      id: 's2',
      name: 'Remera spum',
      characteristics: [{ characteristicId: 'talle', optionId: 'l' }],
      characteristicsLabel: 'L',
    };
    supplies.push(remera);
    unitPrices['s2'] = 300;
    const names = (kind: string) =>
      service
        .priceItems([talle])
        .rows.filter((row) => row.kind === kind)
        .map((row) => row.name);
    form.controls.supplyLines.setValue([
      { id: 'l1', supplyId: 's2', quantity: 1 },
      { id: 'l2', supplyId: 's2', quantity: 1, fixed: true },
      { id: 'l3', supplyId: 's1', quantity: 1 },
    ]);
    form.controls.packagingLines.setValue([
      { id: 'k1', supplyId: 's2', quantity: 1 },
    ]);
    expect(names('supply')).toEqual([
      'Remera spum · todos los talles',
      'Remera spum · L',
      'Tinta',
    ]);
    expect(names('packaging')).toEqual(['Remera spum · L']);
    supplies.pop();
    delete unitPrices['s2'];
  });

  it('cambiar el % de un insumo guarda su % y el producto sigue en Calculado', () => {
    const row = service.priceItems().rows.find((r) => r.kind === 'supply')!;
    service.setItemPercent(row, 50);
    expect(form.controls.supplyLines.value[0].marginPercent).toBe(50);
    const next = service.priceItems().rows.find((r) => r.kind === 'supply')!;
    expect(next.total).toBe(1650);
    expect(next.adjusted).toBeTrue();
    expect(service.fixedPriceMode).toBeFalse();
    expect(service.isUsingCalculatedPrice).toBeTrue();
    const args = pricingStore.setPriceAdjustments.calls.mostRecent().args[0];
    expect(args.supplyPrice).toBe(1650);
    expect(args.packagingPrice).toBeNull();
  });

  it('cambiar el total de un ítem calcula su %', () => {
    const row = service.priceItems().rows.find((r) => r.kind === 'packaging')!;
    service.setItemTotal(row, 300);
    expect(form.controls.packagingLines.value[0].marginPercent).toBeCloseTo(50, 5);
  });

  it('«Por defecto» borra el % guardado', () => {
    const row = service.priceItems().rows.find((r) => r.kind === 'supply')!;
    service.setItemPercent(row, 10);
    const adjusted = service.priceItems().rows.find((r) => r.kind === 'supply')!;
    service.resetItem(adjusted);
    expect('marginPercent' in form.controls.supplyLines.value[0]).toBeFalse();
    expect(service.hasPriceAdjustments).toBeFalse();
  });

  it('el % del proceso se guarda en el control y reemplaza al margen del área', () => {
    const row = service.priceItems().rows.find((r) => r.kind === 'process')!;
    service.setItemPercent(row, 100);
    expect(form.controls.processMarginPercent.value).toBe(100);
    const next = service.priceItems().rows.find((r) => r.kind === 'process')!;
    expect(next.total).toBe(2000);
    expect(pricingStore.setPriceAdjustments.calls.mostRecent().args[0].processMarginPercent).toBe(100);
  });

  it('un producto reabierto con ajustes sigue en «Calculado»', () => {
    const row = service.priceItems().rows.find((r) => r.kind === 'supply')!;
    service.setItemPercent(row, 10);
    service.bind({
      form,
      catalogProducts: [],
      product: { id: 'p1', type: ProductType.ESTAMPADO, price: 9999 } as unknown as Product,
    });
    service.resetFromState({
      cost: 0,
      costBreakdown: null,
      computedPrice: 100,
      appliedMarginPercent: null,
    });
    expect(service.fixedPriceMode).toBeFalse();
  });
});
