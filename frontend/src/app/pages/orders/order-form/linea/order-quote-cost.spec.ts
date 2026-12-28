import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { OrderQuoteFilamentsComponent } from '../../../../components/order-quote-filaments/order-quote-filaments.component';
import { OrderQuotePrintComponent } from '../../../../components/order-quote-print/order-quote-print.component';
import { OrderQuoteResinAlcoholComponent } from '../../../../components/order-quote-resin-alcohol/order-quote-resin-alcohol.component';
import { OrderQuoteResinCureComponent } from '../../../../components/order-quote-resin-cure/order-quote-resin-cure.component';
import { OrderQuoteResinMaterialComponent } from '../../../../components/order-quote-resin-material/order-quote-resin-material.component';
import { OrderQuoteResinWashComponent } from '../../../../components/order-quote-resin-wash/order-quote-resin-wash.component';
import {
  FilamentType,
  GeneralSettings,
  ImpresoWithCost,
  MachineProfileRole,
  OrderLineDraft,
  PaperType,
  Product,
  ProductType,
  ServiceType,
  Supply,
  SupplyCategory,
} from '../../../../core/models';
import { ProductCostCalculationService } from '../../../../core/services/product-cost-calculation.service';
import { syncEstampadoQuotePricing } from '../../../../shared/utils/order-estampado-quote.util';
import { syncFdmQuotePricing } from '../../../../shared/utils/order-fdm-quote.util';
import { OrderFormComponent } from '../order-form.component';
import { OrderFormLineComponent } from './order-form-line.component';
import { OrderQuote3dCompositionComponent } from './order-quote-3d-composition/order-quote-3d-composition.component';
import { OrderQuoteEstampadoCompositionComponent } from './order-quote-estampado-composition/order-quote-estampado-composition.component';

/**
 * El mismo costo se muestra en varios lugares de la línea de pedido y de
 * presupuesto (§16.1.1). Estos tests fijan que todos den el mismo número.
 */
const settings = {
  electricityCostPerKwh: 100,
  laborCostPerHour: 2000,
  errorMarginPercent: 10,
  filamentPrices: [],
  filamentTypeAverages: { pla: 20000, petg: 30000 },
  resinTypes: [{ id: 'r1', code: 'STANDARD', label: 'Estándar', pricePerLiter: 40000 }],
  resinPrices: [{ materialType: 'STANDARD', pricePerLiter: 40000 }],
  resinTypeAverages: { STANDARD: 40000 },
  paperPricesPerSqm: { dtf: 20000, dtfUv: 40000, sublimacion: 3000 },
  machineProfiles: [
    { id: 'fdm-1', name: 'A1', role: MachineProfileRole.PRINT, watts: 1000, costPerHour: 200, productType: ProductType.FDM, costBase: true },
    { id: 'fdm-2', name: 'X1', role: MachineProfileRole.PRINT, watts: 2000, costPerHour: 500, productType: ProductType.FDM },
    { id: 'res-1', name: 'Mars', role: MachineProfileRole.PRINT, watts: 500, costPerHour: 300, productType: ProductType.RESINA, costBase: true },
    { id: 'res-w', name: 'Lavado', role: MachineProfileRole.WASH, watts: 100, costPerHour: 60, productType: ProductType.RESINA, washSupplyId: 'alcohol', consumptionMl: 500, washBathUses: 10 },
    { id: 'res-c', name: 'Curado', role: MachineProfileRole.CURE, watts: 100, costPerHour: 120, productType: ProductType.RESINA },
    { id: 'est-1', name: 'Plancha', role: MachineProfileRole.PRESS, watts: 1500, costPerHour: 600, productType: ProductType.ESTAMPADO },
  ],
} as unknown as GeneralSettings;

const supplies = [
  { id: 'remera', name: 'Remera', category: SupplyCategory.ESTAMPADO, unit: 'u', unitPrice: 3000 },
  { id: 'iman', name: 'Imán', category: SupplyCategory.ESTAMPADO, unit: 'u', unitPrice: 150 },
  { id: 'caja', name: 'Caja', category: SupplyCategory.PACKAGING, unit: 'u', unitPrice: 400 },
  { id: 'alcohol', name: 'Alcohol', category: SupplyCategory.RESINA, unit: 'l', unitPrice: 2000 },
] as unknown as Supply[];

const impresos = [
  { id: 'logo', name: 'Logo', paperType: PaperType.DTF, widthCm: 10, heightCm: 20 },
] as unknown as ImpresoWithCost[];

const margins = {
  [ServiceType.IMPRESION_3D]: 100,
  [ServiceType.ESTAMPADO]: 60,
};

interface QuoteCosts {
  material: number;
  print: number;
  error: number;
  resin: number[];
  estampado: unknown;
  calculated: number;
  unitCost: number;
  formUnitCost: number;
}

/** Instancia sin plantilla: solo interesan los cálculos. */
function make<T>(type: { prototype: T }, fields: object): any {
  const instance = Object.create(type.prototype as object);
  for (const [key, value] of Object.entries(fields)) {
    Object.defineProperty(instance, key, { value, writable: true, configurable: true });
  }
  return instance;
}

function quoteCosts(
  line: OrderLineDraft,
  product: Product | null,
  costCalculator: ProductCostCalculationService,
  generalSettings: GeneralSettings = settings,
): QuoteCosts {
  const fields = {
    line,
    product,
    products: product ? [product] : [],
    generalSettings,
    supplies,
    impresos,
    costCalculator,
    profitMargins: margins,
  };
  const row = make(OrderFormLineComponent, fields);
  const estampado = make(OrderQuoteEstampadoCompositionComponent, fields).costs;
  return {
    material: make(OrderQuoteFilamentsComponent, fields).materialCost,
    print: make(OrderQuotePrintComponent, fields).printCost,
    error: make(OrderQuote3dCompositionComponent, fields).errorMarginCost,
    resin: [
      make(OrderQuoteResinMaterialComponent, fields).resinCost,
      make(OrderQuoteResinAlcoholComponent, fields).washSupplyCost,
      make(OrderQuoteResinWashComponent, fields).washMachineCost,
      make(OrderQuoteResinCureComponent, fields).cureMachineCost,
    ],
    estampado: [
      estampado.prints, estampado.supplies, estampado.press, estampado.labor,
      estampado.errorMargin, estampado.pressMinutes, estampado.energy, estampado.machine,
    ],
    calculated: row['calculatedUnitPrice'](),
    unitCost: row.unitCost,
    formUnitCost: make(OrderFormComponent, fields).lineUnitCost(line),
  };
}

function draft(data: Partial<OrderLineDraft>): OrderLineDraft {
  return { quantity: 1, serviceType: ServiceType.IMPRESION_3D, ...data } as OrderLineDraft;
}

describe('costo de la línea de pedido o presupuesto (§16.1.1)', () => {
  let calculator: ProductCostCalculationService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: Store, useValue: { selectSignal: () => signal([]) } }],
    });
    calculator = TestBed.inject(ProductCostCalculationService);
  });

  const fdm = draft({
    grams: 100,
    printTimeHours: 2,
    workTimeHours: 0.5,
    filamentType: FilamentType.PLA,
    filaments: [
      { id: 'a', filamentType: FilamentType.PLA, grams: 60 },
      { id: 'b', filamentType: FilamentType.PETG, grams: 40 },
    ] as OrderLineDraft['filaments'],
  });
  const resina = draft({
    printProcess: 'resina',
    resinType: 'STANDARD',
    grams: 50,
    printTimeHours: 3,
    washMinutes: 10,
    cureMinutes: 5,
    workTimeHours: 1,
  });
  const estampado = draft({
    serviceType: ServiceType.ESTAMPADO,
    workTimeHours: 0.25,
    estampadoPrints: [{ id: 'p', paperType: PaperType.DTF, impresoId: 'logo', quantity: 2 }],
    estampadoPressCycles: [{ id: 'c', pressMinutes: 2, bajadas: 3 }],
    estampadoSupplies: [{ id: 's', supplyId: 'remera', quantity: 1 }],
  });
  const conCajas = { packagingSupplies: [{ id: 'k', supplyId: 'caja', quantity: 2 }] };

  it('filamento: el desglose suma el costo y el calculado coincide con el precio', () => {
    // 2.400 de material + 600 de luz y máquina + 10 % de error (300) + 1.000 de mano de obra.
    const line = { ...fdm };
    syncFdmQuotePricing(line, settings, calculator, 100, { supplies });
    const costs = quoteCosts(line, null, calculator);

    expect([costs.material, costs.print, costs.error]).toEqual([2400, 600, 300]);
    expect(line.unitCost).toBe(4300);
    expect(line.unitPrice).toBe(7300);
    expect(costs.calculated).toBe(7300);
    expect([costs.unitCost, costs.formUnitCost]).toEqual([4300, 4300]);
  });

  it('resina: material, alcohol, impresión, lavado y curado suman el costo', () => {
    const line = { ...resina };
    syncFdmQuotePricing(line, settings, calculator, 100, {
      supplies,
      washMinutes: line.washMinutes,
      cureMinutes: line.cureMinutes,
    });
    const costs = quoteCosts(line, null, calculator);

    expect(costs.resin).toEqual([2000, 100, 12, 11]);
    expect(costs.print).toBe(1050);
    expect(costs.error).toBe(307);
    expect(line.unitCost).toBe(2000 + 100 + 1050 + 12 + 11 + 307 + 2000);
    expect(costs.calculated).toBe(line.unitPrice as number);
  });

  it('estampado: línea, desglose y formulario dan lo mismo aunque falte el costo guardado', () => {
    const costs = quoteCosts({ ...estampado }, null, calculator);

    // impresos, insumos, plancha, mano de obra, error, minutos, luz, máquina.
    expect(costs.estampado).toEqual([800, 3000, 75, 500, 388, 6, 15, 60]);
    expect([costs.unitCost, costs.formUnitCost]).toEqual([4763, 4763]);
    expect(costs.calculated).toBe(8288);

    const line = { ...estampado };
    syncEstampadoQuotePricing(line, settings, calculator, 60, { supplies, impresos });
    expect([line.unitCost, line.unitPrice]).toEqual([4763, 8288]);
  });

  it('insumos y packaging: el calculado sigue al precio en filamento y estampado', () => {
    const line3d = { ...fdm, ...conCajas, estampadoSupplies: estampado.estampadoSupplies };
    syncFdmQuotePricing(line3d, settings, calculator, 100, { supplies });
    expect(quoteCosts(line3d, null, calculator).calculated).toBe(line3d.unitPrice as number);

    const lineEst = { ...estampado, ...conCajas };
    syncEstampadoQuotePricing(lineEst, settings, calculator, 60, { supplies, impresos });
    expect(quoteCosts(lineEst, null, calculator).calculated).toBe(lineEst.unitPrice as number);
  });

  it('el margen de error de Ajustes va de 0 a 100', () => {
    const errorWith = (errorMarginPercent: number) =>
      quoteCosts({ ...fdm }, null, calculator, { ...settings, errorMarginPercent }).error;
    expect([errorWith(0), errorWith(7.5), errorWith(150)]).toEqual([0, 225, 3000]);
  });

  describe('total del desglose', () => {
    const composition = (
      type: { prototype: unknown },
      line: OrderLineDraft,
      product: Product | null = null,
    ) =>
      make(type, {
        line,
        product,
        generalSettings: settings,
        supplies,
        impresos,
        costCalculator: calculator,
        preferredPrinterId: null,
      });
    const total3d = (line: OrderLineDraft, product: Product | null = null) =>
      composition(OrderQuote3dCompositionComponent, line, product).totalCost;
    const conInsumo = { estampadoSupplies: [{ id: 's', supplyId: 'iman', quantity: 1 }] };

    it('filamento: suma todas las filas, con insumos y packaging', () => {
      expect(total3d({ ...fdm })).toBe(4300);
      // + 150 de insumo + 15 de su error + 800 de cajas.
      expect(total3d({ ...fdm, ...conCajas, ...conInsumo })).toBe(4300 + 150 + 15 + 800);
    });

    it('filamento: incluye la purga del producto', () => {
      const product = { id: 'prod-1', type: ProductType.FDM, purgeGrams: 20 } as unknown as Product;
      expect(total3d({ ...fdm, productId: 'prod-1' }, product)).toBe(4850);
    });

    it('producto armado con piezas: suma solo las filas que muestra', () => {
      const combo = {
        id: 'combo',
        type: ProductType.FDM,
        includesPieces: true,
        components: [{ productId: 'pieza', quantity: 2 }],
      } as unknown as Product;
      const line = { ...conInsumo, ...conCajas, productId: 'combo', workTimeHours: 0.5 };
      // 150 de insumo + 15 de su error + 800 de cajas + 1.000 de mano de obra.
      expect(total3d(draft(line), combo)).toBe(1965);
      // Con los gramos de las piezas en la línea, solo cambia la fila del error (+300).
      expect(total3d({ ...fdm, ...line }, combo)).toBe(2265);
    });

    it('es la suma del desglose, no el costo guardado de la línea', () => {
      expect(total3d({ ...fdm, unitCost: 9999 })).toBe(4300);
    });

    it('resina: suma material, alcohol, impresión, lavado, curado, error y mano de obra', () => {
      expect(total3d({ ...resina })).toBe(5480);
    });

    it('sin material ni horas de impresión suma la mano de obra', () => {
      expect(total3d(draft({ workTimeHours: 0.5 }))).toBe(1000);
    });

    it('estampado: suma impresos, insumos, plancha, mano de obra, error y packaging', () => {
      const total = (line: OrderLineDraft) =>
        composition(OrderQuoteEstampadoCompositionComponent, line).totalCost;
      expect(total({ ...estampado })).toBe(4763);
      expect(total({ ...estampado, ...conCajas })).toBe(5563);
    });
  });

  describe('purga del producto (FDM)', () => {
    const product = (data: object = {}) =>
      ({
        id: 'prod-1',
        type: ProductType.FDM,
        name: 'Soporte',
        cost: 4850,
        price: 8350,
        purgeGrams: 20,
        ...data,
      }) as unknown as Product;
    const line = { ...fdm, productId: 'prod-1', unitCost: 4850 };

    it('entra al margen de error y al calculado', () => {
      const costs = quoteCosts({ ...line }, product(), calculator);
      // 2.400 de material + 500 de purga + 600 de luz y máquina = 3.500; error 350.
      expect([costs.material, costs.print, costs.error]).toEqual([2400, 600, 350]);
      expect(costs.calculated).toBe(8350);
    });

    it('tiene su fila: con ella, el desglose suma el costo', () => {
      const composition = make(OrderQuote3dCompositionComponent, {
        line: { ...line },
        product: product(),
        generalSettings: settings,
        supplies,
        costCalculator: calculator,
        preferredPrinterId: null,
      });
      expect(composition.purgeCost).toBe(500);
      expect(composition.purgeMeta).toBe('20 g · se descartan al cambiar de color');
      const costs = quoteCosts({ ...line }, product(), calculator);
      const labor = 1000;
      expect(costs.material + composition.purgeCost + costs.print + costs.error + labor).toBe(4850);
    });

    it('no repite la fila en el formulario de producto, que ya tiene la suya', () => {
      const composition = make(OrderQuote3dCompositionComponent, {
        line: { ...fdm, purgeGrams: 20 },
        product: null,
      });
      expect(composition.productPurgeGrams).toBe(0);
    });

    it('la leyenda del margen de error la nombra', () => {
      const composition = make(OrderQuote3dCompositionComponent, {
        line: { ...line },
        product: product(),
        generalSettings: settings,
        supplies,
      });
      expect(composition.errorMarginMeta).toBe('10% sobre material, purga, luz y máquina');
    });

    it('no cuenta en un producto armado con piezas ni en una línea sin producto', () => {
      const armado = product({ includesPieces: true, components: [{ productId: 'x', quantity: 1 }] });
      expect(quoteCosts({ ...line }, armado, calculator).error).toBe(300);
      expect(quoteCosts({ ...fdm }, null, calculator).error).toBe(300);
    });
  });

  describe('impresora preferida del producto (FDM)', () => {
    const productWith = (preferredPrinterId: string | null) =>
      ({
        id: 'prod-1',
        type: ProductType.FDM,
        name: 'Soporte',
        cost: 5180,
        price: 8980,
        preferredPrinterId,
      }) as unknown as Product;
    const costsWith = (preferredPrinterId: string | null) =>
      quoteCosts(
        { ...fdm, productId: 'prod-1', unitCost: 5180 },
        productWith(preferredPrinterId),
        calculator,
      );

    it('usa su luz y máquina en la impresión, el error y el calculado', () => {
      const costs = costsWith('fdm-2');
      // 2.400 de material + 1.400 de la X1 + 380 de error + 1.000 de mano de obra = 5.180.
      expect([costs.material, costs.print, costs.error]).toEqual([2400, 1400, 380]);
      expect(costs.calculated).toBe(8980);
    });

    it('en el formulario de producto vale la elegida, aunque no esté guardada', () => {
      const fields = {
        line: { ...fdm },
        product: null,
        generalSettings: settings,
        supplies,
        costCalculator: calculator,
        preferredPrinterId: 'fdm-2',
      };
      expect(make(OrderQuotePrintComponent, fields).printCost).toBe(1400);
      expect(make(OrderQuote3dCompositionComponent, fields).errorMarginCost).toBe(380);
    });

    it('sin preferida, o si ya no existe, usa la impresora por defecto', () => {
      for (const id of [null, 'borrada']) {
        const costs = costsWith(id);
        expect([costs.print, costs.error]).toEqual([600, 300]);
      }
    });
  });
});
