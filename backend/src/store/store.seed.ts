import {
  OrderStatus,
  PaperType,
  ProductType,
  ServiceType,
  FilamentType,
  ResinType,
  SupplyCategory,
  QuoteStatus,
  TreasuryExpenseCategory,
  TreasuryMovementDirection,
  BrandMaterialType,
  CalendarEntryKind,
  CalendarNotify,
  CalendarRepeat,
  ChatAuthor,
  ChatChannel,
  ChatDirection,
  ChatMessageStatus,
  CustomerSource,
  CustomerType,
  FairStatus,
  PaymentMethod,
} from '../common/enums';
import { adoptLegacyBrandNames } from './brand-link.util';
import { StoreState } from './store.state';
import {
  ChatConversation,
  ChatMessage,
  Fair,
  Product,
  Order,
  Quote,
  RetailSale,
} from '../common/interfaces';
import { defaultAccountForMethod } from '../treasury/treasury-account.util';
import { createDefaultMachineProfiles } from '../settings/machine-profile.util';
import { ensureOrderStatusHistory } from '../orders/order-status-history.util';
import { adoptLegacySuppliers } from '../supplies/supplier-migration.util';
import { DEFAULT_COLOR_CATALOG } from './default-colors.seed';
import { DEFAULT_FILAMENT_TYPE_CATALOG } from './default-filament-types.seed';
import { DEFAULT_RESIN_TYPE_CATALOG } from './default-resin-types.seed';
import {
  normalizePaperReferenceSheets,
  syncPaperPricesFromReferenceSheets,
} from '../common/paper-cost.util';
import { defaultIntegrations } from '../settings/integrations.util';
import { DEFAULT_WHOLESALE_DISCOUNT } from '../settings/wholesale-discount.util';
import { DEFAULT_AUTOMATIC_ALERTS } from '../settings/automatic-alerts.util';
import { DEFAULT_AGENT_TOOLS } from '../settings/agent-tools.util';
import { DEFAULT_ATTENDANT } from '../settings/attendant-settings.util';

function defaultPaperReferenceSheets() {
  return normalizePaperReferenceSheets(undefined, {
    sublimacion: 4500,
    dtf: 6500,
    dtfUv: 8500,
  });
}

export function createEmptyState(): StoreState {
  return {
    generalSettings: {
      electricityCostPerKwh: 0,
      powerConsumptions: [],
      machineCosts: [],
      machineProfiles: createDefaultMachineProfiles(),
      laborCostPerHour: 0,
      modelingRatePerHour: 0,
      graphicDesignRatePerHour: 0,
      profitMargins: {
        impresion_3d: 40,
        diseno_grafico: 50,
        modelado: 50,
        estampado: 35,
      },
      wholesaleDiscount: {
        ...DEFAULT_WHOLESALE_DISCOUNT,
        serviceTypes: [...DEFAULT_WHOLESALE_DISCOUNT.serviceTypes],
      },
      integrations: defaultIntegrations(),
      automaticAlerts: { ...DEFAULT_AUTOMATIC_ALERTS },
      agentTools: { ...DEFAULT_AGENT_TOOLS },
      attendant: { ...DEFAULT_ATTENDANT },
      paperPricesPerSqm: {
        sublimacion: 0,
        dtf: 0,
        dtfUv: 0,
      },
      paperReferenceSheets: normalizePaperReferenceSheets(undefined, {
        sublimacion: 0,
        dtf: 0,
        dtfUv: 0,
      }),
      filamentPrices: [],
      resinPrices: [],
      errorMarginPercent: 0,
      filamentTypeAverages: {},
      resinTypeAverages: {},
      colors: [...DEFAULT_COLOR_CATALOG],
      filamentTypes: [...DEFAULT_FILAMENT_TYPE_CATALOG],
      resinTypes: [...DEFAULT_RESIN_TYPE_CATALOG],
    },
    brands: [],
    supplies: [],
    impresos: [],
    categories: [],
    products: [],
    customers: [],
    orders: [],
    quotes: [],
    printJobs: [],
    retailSales: [],
    treasuryExpenses: [],
    calendarEntries: [],
    fairs: [],
    suppliers: [],
    spools: [],
    supplyMovements: [],
    chatConversations: [],
    chatMessages: [],
    tiendanubeLinks: [],
    tiendanubeCategoryLinks: [],
    characteristics: [],
    photoBackgrounds: [],
  };
}

export function createSeedState(): StoreState {
  const generalSettings = {
    electricityCostPerKwh: 85,
    powerConsumptions: [
      { id: 'pw-1', name: 'Impresora FDM', watts: 120 },
      { id: 'pw-2', name: 'Impresora Resina', watts: 60 },
      { id: 'pw-3', name: 'Prensa estampado', watts: 350 },
    ],
    machineCosts: [
      { id: 'mc-1', name: 'Impresora FDM', costPerHour: 150 },
      { id: 'mc-2', name: 'Impresora Resina', costPerHour: 200 },
    ],
    machineProfiles: createDefaultMachineProfiles().map((profile) =>
      profile.id === 'mp-res-wash'
        ? { ...profile, washSupplyId: 'sup-3b' }
        : profile,
    ),
    laborCostPerHour: 800,
    modelingRatePerHour: 0,
    graphicDesignRatePerHour: 0,
    profitMargins: {
      impresion_3d: 40,
      diseno_grafico: 50,
      modelado: 50,
      estampado: 35,
    },
    wholesaleDiscount: {
      ...DEFAULT_WHOLESALE_DISCOUNT,
      serviceTypes: [...DEFAULT_WHOLESALE_DISCOUNT.serviceTypes],
    },
    integrations: defaultIntegrations(),
    automaticAlerts: { ...DEFAULT_AUTOMATIC_ALERTS },
    agentTools: { ...DEFAULT_AGENT_TOOLS },
    attendant: { ...DEFAULT_ATTENDANT },
    paperPricesPerSqm: syncPaperPricesFromReferenceSheets(
      defaultPaperReferenceSheets(),
    ),
    paperReferenceSheets: defaultPaperReferenceSheets(),
    filamentPrices: [
      {
        id: 'fp-1',
        brand: 'FilAr',
        filamentTypeId: 'ft_pla',
        materialType: FilamentType.PLA,
        pricePerKg: 18000,
      },
      {
        id: 'fp-2',
        brand: 'FilAr',
        filamentTypeId: 'ft_abs',
        materialType: FilamentType.ABS,
        pricePerKg: 22000,
      },
      {
        id: 'fp-3',
        brand: 'FilAr',
        filamentTypeId: 'ft_petg',
        materialType: FilamentType.PETG,
        pricePerKg: 24000,
      },
      {
        id: 'fp-4',
        brand: 'Printalot',
        filamentTypeId: 'ft_pla',
        materialType: FilamentType.PLA,
        pricePerKg: 16500,
      },
      {
        id: 'fp-5',
        brand: 'Printalot',
        filamentTypeId: 'ft_tpu',
        materialType: FilamentType.TPU,
        pricePerKg: 28000,
      },
    ],
    resinPrices: [
      {
        id: 'rp-1',
        brand: 'Elegoo',
        resinTypeId: 'rt_translucida',
        resinType: ResinType.TRANSLUCIDA,
        pricePerLiter: 35000,
      },
      {
        id: 'rp-2',
        brand: 'Elegoo',
        resinTypeId: 'rt_dura',
        resinType: ResinType.DURA,
        pricePerLiter: 32000,
      },
      {
        id: 'rp-3',
        brand: 'Anycubic',
        resinTypeId: 'rt_estandar',
        resinType: ResinType.ESTANDAR,
        pricePerLiter: 30000,
      },
    ],
    errorMarginPercent: 5,
    filamentTypeAverages: {},
    resinTypeAverages: {},
    colors: [...DEFAULT_COLOR_CATALOG],
    filamentTypes: [...DEFAULT_FILAMENT_TYPE_CATALOG],
    resinTypes: [...DEFAULT_RESIN_TYPE_CATALOG],
  };

  const supplies = [
    {
      id: 'sup-1',
      name: 'Filamento PLA Negro',
      category: SupplyCategory.FDM,
      filamentType: FilamentType.PLA,
      brand: 'FilAr',
      unit: 'kg',
      quantity: 2.5,
      minStock: 1,
      unitPrice: 18000,
      priceFromSettings: true,
      supplier: 'FilAr 3D',
      colorId: 'clr-1',
      updatedAt: '2026-07-01T00:00:00.000Z',
    },
    {
      id: 'sup-2',
      name: 'Filamento ABS Blanco',
      category: SupplyCategory.FDM,
      filamentType: FilamentType.ABS,
      brand: 'FilAr',
      unit: 'kg',
      quantity: 0.8,
      minStock: 1,
      unitPrice: 22000,
      priceFromSettings: true,
      supplier: 'FilAr 3D',
      colorId: 'clr-2',
      updatedAt: '2026-07-01T00:00:00.000Z',
    },
    {
      id: 'sup-3',
      name: 'Resina translúcida',
      category: SupplyCategory.RESINA,
      resinType: ResinType.TRANSLUCIDA,
      brand: 'Elegoo',
      unit: 'L',
      quantity: 1.2,
      minStock: 0.5,
      unitPrice: 35000,
      priceFromSettings: true,
      supplier: 'Elegoo Store',
      colorId: 'clr-50',
      updatedAt: '2026-06-15T00:00:00.000Z',
    },
    {
      id: 'sup-3b',
      name: 'Alcohol isopropílico 99%',
      category: SupplyCategory.RESINA,
      unit: 'L',
      quantity: 2,
      minStock: 0.5,
      unitPrice: 4500,
      priceFromSettings: false,
      supplier: 'Química local',
      updatedAt: '2026-06-15T00:00:00.000Z',
    },
    {
      id: 'sup-4',
      name: 'Tinta DTF CMYK',
      category: SupplyCategory.ESTAMPADO,
      unit: 'ml',
      quantity: 500,
      minStock: 200,
      unitPrice: 12,
      priceFromSettings: false,
      supplier: 'Textil Ink',
      colorId: 'clr-10',
      updatedAt: '2026-06-20T00:00:00.000Z',
    },
    {
      id: 'sup-5',
      name: 'Remeras algodón 180g',
      category: SupplyCategory.ESTAMPADO,
      unit: 'unidad',
      quantity: 45,
      minStock: 20,
      unitPrice: 3500,
      priceFromSettings: false,
      supplier: 'Textil Mayorista',
      colorId: 'clr-2',
      updatedAt: '2026-07-03T00:00:00.000Z',
    },
    {
      id: 'sup-6',
      name: 'Tazas cerámica blanca',
      category: SupplyCategory.ESTAMPADO,
      unit: 'unidad',
      quantity: 30,
      minStock: 10,
      unitPrice: 2800,
      priceFromSettings: false,
      supplier: 'Sublimación AR',
      colorId: 'clr-2',
      updatedAt: '2026-06-28T00:00:00.000Z',
    },
  ];

  const impresos = [
    {
      id: 'imp-1',
      name: 'Logo',
      paperType: PaperType.DTF,
      widthCm: 10,
      heightCm: 10,
      updatedAt: '2026-07-01T00:00:00.000Z',
    },
    {
      id: 'imp-2',
      name: 'Estampa 25×25',
      paperType: PaperType.DTF,
      widthCm: 25,
      heightCm: 25,
      updatedAt: '2026-07-01T00:00:00.000Z',
    },
    {
      id: 'imp-3',
      name: 'Estampa 40×30',
      paperType: PaperType.DTF,
      widthCm: 40,
      heightCm: 30,
      updatedAt: '2026-07-01T00:00:00.000Z',
    },
    {
      id: 'imp-4',
      name: 'Full A4 sublimación',
      paperType: PaperType.SUBLIMACION,
      widthCm: 21,
      heightCm: 29.7,
      updatedAt: '2026-07-01T00:00:00.000Z',
    },
    {
      id: 'imp-5',
      name: 'Etiqueta DTF UV',
      paperType: PaperType.DTF_UV,
      widthCm: 8,
      heightCm: 8,
      updatedAt: '2026-07-01T00:00:00.000Z',
    },
  ];

  const categories = [
    {
      id: 'cat-1',
      name: 'Figuras',
      productTypes: [ProductType.FDM, ProductType.RESINA],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-2',
      name: 'Llaveros',
      productTypes: [ProductType.FDM, ProductType.RESINA],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-3',
      name: 'Prototipos',
      productTypes: [ProductType.FDM, ProductType.RESINA],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-4',
      name: 'Repuestos',
      productTypes: [ProductType.FDM, ProductType.RESINA],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-5',
      name: 'Decoración',
      productTypes: [ProductType.FDM, ProductType.RESINA],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-6',
      name: 'Remeras',
      productTypes: [ProductType.ESTAMPADO],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-7',
      name: 'Buzos',
      productTypes: [ProductType.ESTAMPADO],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-8',
      name: 'Gorras',
      productTypes: [ProductType.ESTAMPADO],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-9',
      name: 'Tazas',
      productTypes: [ProductType.ESTAMPADO],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cat-10',
      name: 'Bolsas',
      productTypes: [ProductType.ESTAMPADO],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const products = [
    {
      id: 'prod-1',
      name: 'Figura personalizada PLA',
      images: [],
      attachments: [],
      updatedAt: '2026-07-01T11:00:00.000Z',
      price: 8500,
      cost: 3200,
      profit: 5300,
      categoryIds: ['cat-1'],
      published: true,
      components: [],
      assemblyTimeHours: 0,
      type: ProductType.FDM,
      size: '12 × 8 × 5 cm',
      grams: 45,
      printTimeHours: 3.5,
      workTimeHours: 0.5,
      brand: 'FilAr',
      filamentType: FilamentType.PLA,
      filaments: [
        {
          id: 'ff-seed-1a',
          filamentType: FilamentType.PLA,
          grams: 30,
          brand: 'FilAr',
        },
        {
          id: 'ff-seed-1b',
          filamentType: FilamentType.PLA,
          grams: 15,
          brand: 'FilAr',
        },
      ],
      purgeGrams: 9,
      colorChanges: 14,
    },
    {
      id: 'prod-2',
      name: 'Prototipo funcional ABS',
      images: [],
      attachments: [],
      updatedAt: '2026-07-05T09:30:00.000Z',
      price: 12000,
      cost: 4800,
      profit: 7200,
      categoryIds: ['cat-3'],
      published: true,
      components: [],
      assemblyTimeHours: 0,
      type: ProductType.FDM,
      size: '15 × 10 × 6 cm',
      grams: 80,
      printTimeHours: 5,
      workTimeHours: 1,
      brand: 'FilAr',
      filamentType: FilamentType.ABS,
    },
    {
      id: 'prod-3',
      name: 'Miniatura resina',
      images: [],
      attachments: [],
      updatedAt: '2026-06-20T14:00:00.000Z',
      price: 4500,
      cost: 1500,
      profit: 3000,
      categoryIds: ['cat-1'],
      published: true,
      components: [],
      assemblyTimeHours: 0,
      type: ProductType.RESINA,
      size: '8 × 5 × 4 cm',
      grams: 25,
      printTimeHours: 2,
      workTimeHours: 1.5,
      brand: 'Elegoo',
      resinType: ResinType.TRANSLUCIDA,
    },
    {
      id: 'prod-4',
      name: 'Remera estampada DTF',
      images: [],
      attachments: [],
      updatedAt: '2026-06-28T15:00:00.000Z',
      price: 6500,
      cost: 2800,
      profit: 3700,
      categoryIds: ['cat-6'],
      published: true,
      components: [],
      assemblyTimeHours: 0,
      type: ProductType.ESTAMPADO,
      size: '20 × 25 cm',
    },
    {
      id: 'prod-5',
      name: 'Buzo con estampado vinílico',
      images: [],
      attachments: [],
      updatedAt: '2026-07-03T10:00:00.000Z',
      price: 9800,
      cost: 4200,
      profit: 5600,
      categoryIds: ['cat-7'],
      published: true,
      components: [],
      assemblyTimeHours: 0,
      type: ProductType.ESTAMPADO,
      size: 'A4',
    },
    {
      id: 'prod-6',
      name: 'Llavero corporativo 3D',
      images: [],
      attachments: [],
      updatedAt: '2026-06-15T08:00:00.000Z',
      price: 1200,
      cost: 350,
      profit: 850,
      categoryIds: ['cat-2'],
      published: true,
      components: [],
      assemblyTimeHours: 0,
      type: ProductType.FDM,
      size: '4 × 2 × 0.5 cm',
      grams: 8,
      printTimeHours: 0.4,
      workTimeHours: 0.1,
      brand: 'Printalot',
      filamentType: FilamentType.PLA,
    },
    {
      id: 'prod-7',
      name: 'Base árbol de equilibrio',
      images: [],
      attachments: [],
      updatedAt: '2026-07-08T10:00:00.000Z',
      price: 4500,
      cost: 1800,
      profit: 2700,
      categoryIds: ['cat-4'],
      published: false,
      components: [],
      assemblyTimeHours: 0,
      type: ProductType.FDM,
      size: '10 × 10 × 3 cm',
      grams: 55,
      printTimeHours: 4,
      workTimeHours: 0.5,
      filamentType: FilamentType.PLA,
    },
    {
      id: 'prod-8',
      name: 'Tablero árbol de equilibrio',
      images: [],
      attachments: [],
      updatedAt: '2026-07-08T10:00:00.000Z',
      price: 3200,
      cost: 1200,
      profit: 2000,
      categoryIds: ['cat-4'],
      published: false,
      components: [],
      assemblyTimeHours: 0,
      type: ProductType.FDM,
      size: '18 × 18 × 0.8 cm',
      grams: 35,
      printTimeHours: 2.5,
      workTimeHours: 0.3,
      filamentType: FilamentType.PLA,
    },
    {
      id: 'prod-9',
      name: 'Pieza de juego (árbol)',
      images: [],
      attachments: [],
      updatedAt: '2026-07-08T10:00:00.000Z',
      price: 180,
      cost: 45,
      profit: 135,
      categoryIds: ['cat-4'],
      published: false,
      components: [],
      assemblyTimeHours: 0,
      type: ProductType.FDM,
      size: '3 × 2 × 1 cm',
      grams: 4,
      printTimeHours: 0.25,
      workTimeHours: 0.05,
      filamentType: FilamentType.PLA,
    },
    {
      id: 'prod-10',
      name: 'Árbol de equilibrio (completo)',
      images: [],
      attachments: [],
      updatedAt: '2026-07-09T12:00:00.000Z',
      price: 14500,
      cost: 5220,
      profit: 9280,
      categoryIds: ['cat-4'],
      published: true,
      components: [
        { productId: 'prod-7', quantity: 1 },
        { productId: 'prod-8', quantity: 1 },
        { productId: 'prod-9', quantity: 28 },
      ],
      assemblyTimeHours: 1,
      type: ProductType.FDM,
      size: '18 × 18 × 25 cm',
      grams: 202,
      printTimeHours: 13.5,
      workTimeHours: 3.2,
      filamentType: FilamentType.PLA,
    },
  ];

  const customers = [
    {
      id: 'cust-1',
      name: 'María González',
      email: 'maria@disenocreativo.com',
      phone: '+54 11 4567-8901',
      company: 'Diseño Creativo SA',
      type: CustomerType.PARTICULAR,
      createdAt: '2026-01-15T10:00:00.000Z',
    },
    {
      id: 'cust-2',
      name: 'Carlos Ruiz',
      email: 'carlos@tallermsur.com',
      phone: '+54 11 2345-6789',
      company: 'Taller Mecánico Sur',
      type: CustomerType.PARTICULAR,
      createdAt: '2026-02-03T14:30:00.000Z',
    },
    {
      id: 'cust-3',
      name: 'Lucía Fernández',
      email: 'lucia.f@gmail.com',
      phone: '+54 11 9876-5432',
      type: CustomerType.PARTICULAR,
      createdAt: '2026-03-10T09:15:00.000Z',
    },
    {
      id: 'cust-4',
      name: 'Emprendimientos Norte',
      email: 'contacto@empnorte.com',
      phone: '+54 351 555-0100',
      company: 'Emprendimientos Norte',
      type: CustomerType.REVENDEDOR,
      wholesaleMinimum: 50000,
      createdAt: '2026-04-22T16:45:00.000Z',
    },
    {
      id: 'cust-5',
      name: 'Martina Paz',
      email: '',
      phone: '+54 9 351 555-0142',
      type: CustomerType.PARTICULAR,
      source: CustomerSource.INSTAGRAM,
      createdAt: '2026-11-02T15:20:00.000Z',
    },
  ];

  const orders: Order[] = [
    {
      id: 'ord-1',
      customerId: 'cust-1',
      customerName: 'María González',
      services: [ServiceType.IMPRESION_3D],
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Figura personalizada PLA',
          quantity: 2,
          unitPrice: 8500,
        },
      ],
      status: OrderStatus.EN_PRODUCCION,
      total: 17000,
      description: 'Figuras personalizadas en PLA rojo mate',
      notes: 'Color rojo, acabado mate',
      createdAt: '2026-07-01T11:00:00.000Z',
      dueDate: '2026-07-12T18:00:00.000Z',
    },
    {
      id: 'ord-6',
      customerId: 'cust-1',
      customerName: 'María González',
      services: [ServiceType.ESTAMPADO],
      items: [
        {
          serviceType: ServiceType.ESTAMPADO,
          productId: 'prod-3',
          productName: 'Remera estampada DTF',
          quantity: 10,
          unitPrice: 6500,
        },
      ],
      status: OrderStatus.ENTREGADO,
      total: 65000,
      description: 'Remeras corporativas DTF',
      notes: 'Pedido corporativo entregado',
      createdAt: '2026-05-10T10:00:00.000Z',
      dueDate: '2026-05-25T18:00:00.000Z',
    },
    {
      id: 'ord-2',
      customerId: 'cust-2',
      customerName: 'Carlos Ruiz',
      services: [ServiceType.IMPRESION_3D],
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-2',
          productName: 'Prototipo funcional ABS',
          quantity: 1,
          unitPrice: 12000,
        },
      ],
      status: OrderStatus.PENDIENTE,
      total: 12000,
      description: 'Prototipo funcional en ABS',
      createdAt: '2026-07-05T09:30:00.000Z',
      dueDate: '2026-07-15T18:00:00.000Z',
    },
    {
      id: 'ord-3',
      customerId: 'cust-3',
      customerName: 'Lucía Fernández',
      services: [ServiceType.ESTAMPADO],
      items: [
        {
          serviceType: ServiceType.ESTAMPADO,
          productId: 'prod-3',
          productName: 'Remera estampada DTF',
          quantity: 5,
          unitPrice: 6500,
        },
      ],
      status: OrderStatus.COMPLETADO,
      total: 32500,
      description: 'Remeras estampadas surtidas',
      notes: 'Talles: 2M, 2L, 1XL',
      createdAt: '2026-06-28T15:00:00.000Z',
      dueDate: '2026-07-08T18:00:00.000Z',
    },
    {
      id: 'ord-4',
      customerId: 'cust-4',
      customerName: 'Emprendimientos Norte',
      services: [ServiceType.ESTAMPADO, ServiceType.DISENO_GRAFICO],
      items: [
        {
          serviceType: ServiceType.DISENO_GRAFICO,
          productName: 'Diseño de logo corporativo',
          quantity: 1,
          unitPrice: 15000,
        },
        {
          serviceType: ServiceType.ESTAMPADO,
          productId: 'prod-4',
          productName: 'Buzo con estampado vinílico',
          quantity: 20,
          unitPrice: 9800,
        },
      ],
      status: OrderStatus.EN_PRODUCCION,
      total: 211000,
      description: 'Buzos con logo corporativo',
      notes: 'Logo en pecho y espalda',
      createdAt: '2026-07-03T10:00:00.000Z',
      dueDate: '2026-07-20T18:00:00.000Z',
    },
    {
      id: 'ord-5',
      customerId: 'cust-4',
      customerName: 'Emprendimientos Norte',
      services: [ServiceType.IMPRESION_3D],
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-5',
          productName: 'Llavero corporativo 3D',
          quantity: 100,
          unitPrice: 1200,
        },
      ],
      status: OrderStatus.ENTREGADO,
      total: 120000,
      description: 'Llaveros corporativos 3D',
      createdAt: '2026-06-15T08:00:00.000Z',
      dueDate: '2026-06-25T18:00:00.000Z',
    },
    {
      id: 'ord-7',
      customerId: 'cust-1',
      customerName: 'María González',
      services: [
        ServiceType.DISENO_GRAFICO,
        ServiceType.IMPRESION_3D,
        ServiceType.ESTAMPADO,
      ],
      items: [
        {
          serviceType: ServiceType.DISENO_GRAFICO,
          productName: 'Modelado 3D y arte vectorial',
          quantity: 1,
          unitPrice: 22000,
        },
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Figura personalizada PLA',
          quantity: 1,
          unitPrice: 8500,
        },
        {
          serviceType: ServiceType.ESTAMPADO,
          productId: 'prod-3',
          productName: 'Remera estampada DTF',
          quantity: 3,
          unitPrice: 6500,
        },
      ],
      status: OrderStatus.PENDIENTE,
      total: 50000,
      description: 'Proyecto integral: diseño, pieza 3D y remeras estampadas',
      createdAt: '2026-07-09T12:00:00.000Z',
      dueDate: '2026-07-25T18:00:00.000Z',
    },
  ];

  const printJobs: StoreState['printJobs'] = [];

  const retailSales: RetailSale[] = [
    {
      id: 'sale-1',
      items: [
        {
          productId: 'prod-1',
          productName: 'Figura personalizada PLA',
          quantity: 1,
          unitPrice: 8500,
          lineTotal: 8500,
        },
      ],
      total: 8500,
      notes: 'Venta en mostrador',
      soldAt: '2026-07-08T16:30:00.000Z',
      createdAt: '2026-07-08T16:30:00.000Z',
    },
    {
      id: 'sale-2',
      items: [
        {
          productId: 'prod-9',
          productName: 'Pieza de juego (árbol)',
          quantity: 3,
          unitPrice: 180,
          lineTotal: 540,
        },
        {
          productId: 'prod-8',
          productName: 'Tablero árbol de equilibrio',
          quantity: 1,
          unitPrice: 3200,
          lineTotal: 3200,
        },
      ],
      total: 3740,
      soldAt: '2026-07-09T11:15:00.000Z',
      createdAt: '2026-07-09T11:15:00.000Z',
    },
  ];

  const { fairs, fairSales } = buildSeedFairs();
  retailSales.push(...fairSales);
  const seedChats = buildSeedChats(new Date());

  const ord1 = orders.find((order) => order.id === 'ord-1');
  if (ord1) {
    ord1.statusHistory = [
      {
        id: 'ord-1-hist-1',
        fromStatus: null,
        toStatus: OrderStatus.PENDIENTE,
        changedAt: '2026-07-01T11:00:00.000Z',
        source: 'manual',
      },
      {
        id: 'ord-1-hist-2',
        fromStatus: OrderStatus.PENDIENTE,
        toStatus: OrderStatus.EN_PRODUCCION,
        changedAt: '2026-07-03T14:20:00.000Z',
        source: 'auto',
      },
    ];
  }

  for (const order of orders) {
    if (!order.statusHistory?.length) {
      ensureOrderStatusHistory(order);
    }
  }

  const quotes: StoreState['quotes'] = [
    {
      id: 'quo-1',
      customerId: 'cust-1',
      customerName: 'María González',
      services: [ServiceType.DISENO_GRAFICO],
      items: [
        {
          serviceType: ServiceType.DISENO_GRAFICO,
          productName: 'Identidad visual para feria',
          quantity: 1,
          unitPrice: 45000,
          budgetedHours: 6,
        },
      ],
      status: QuoteStatus.ENVIADO,
      total: 45000,
      quotedAt: '2026-07-12T15:00:00.000Z',
      createdAt: '2026-07-12T15:00:00.000Z',
    },
    {
      id: 'quo-2',
      customerId: 'cust-2',
      customerName: 'Carlos Ruiz',
      services: [ServiceType.IMPRESION_3D],
      items: [
        {
          serviceType: ServiceType.IMPRESION_3D,
          productId: 'prod-1',
          productName: 'Figura personalizada PLA',
          quantity: 4,
          unitPrice: 8500,
        },
      ],
      status: QuoteStatus.BORRADOR,
      total: 34000,
      quotedAt: '2026-07-18T11:30:00.000Z',
      createdAt: '2026-07-18T11:30:00.000Z',
    },
    {
      id: 'quo-3',
      customerId: 'cust-3',
      customerName: 'Lucía Fernández',
      services: [ServiceType.MODELADO, ServiceType.ESTAMPADO],
      items: [
        {
          serviceType: ServiceType.MODELADO,
          productName: 'Modelo 3D de stand',
          quantity: 1,
          unitPrice: 28000,
          budgetedHours: 8,
        },
        {
          serviceType: ServiceType.ESTAMPADO,
          productId: 'prod-3',
          productName: 'Remera estampada DTF',
          quantity: 10,
          unitPrice: 6500,
        },
      ],
      status: QuoteStatus.ACEPTADO,
      total: 93000,
      quotedAt: '2026-07-05T09:00:00.000Z',
      createdAt: '2026-07-05T09:00:00.000Z',
    },
    seedChats.quote,
  ];

  const treasuryExpenses: StoreState['treasuryExpenses'] = [
    {
      id: 'mov-1',
      direction: TreasuryMovementDirection.INCOME,
      category: TreasuryExpenseCategory.PAYMENT,
      name: 'Seña María González',
      quantity: 1,
      unitPrice: 20000,
      amount: 20000,
      description: 'Seña del pedido ord-7',
      referenceId: 'ord-7',
      occurredAt: '2026-07-10T14:00:00.000Z',
      createdAt: '2026-07-10T14:00:00.000Z',
    },
    {
      id: 'mov-2',
      direction: TreasuryMovementDirection.EXPENSE,
      category: TreasuryExpenseCategory.SUPPLY_PURCHASE,
      name: 'Compra filamento PLA',
      quantity: 2,
      unitPrice: 8500,
      amount: 17000,
      description: 'Reposición de PLA blanco',
      occurredAt: '2026-07-11T10:00:00.000Z',
      createdAt: '2026-07-11T10:00:00.000Z',
    },
    {
      id: 'mov-3',
      direction: TreasuryMovementDirection.EXPENSE,
      category: TreasuryExpenseCategory.SALARY,
      name: 'Pago operador',
      quantity: 1,
      unitPrice: 80000,
      amount: 80000,
      description: 'Semana de producción',
      occurredAt: '2026-07-15T18:00:00.000Z',
      createdAt: '2026-07-15T18:00:00.000Z',
    },
    {
      id: 'mov-4',
      direction: TreasuryMovementDirection.EXPENSE,
      category: TreasuryExpenseCategory.LOAN,
      name: 'Préstamo a Julián',
      quantity: 1,
      unitPrice: 15000,
      amount: 15000,
      description: 'Adelanto de caja',
      occurredAt: '2026-07-16T12:00:00.000Z',
      createdAt: '2026-07-16T12:00:00.000Z',
    },
    {
      id: 'mov-5',
      direction: TreasuryMovementDirection.INCOME,
      category: TreasuryExpenseCategory.OTHER,
      name: 'Venta mostrador',
      quantity: 1,
      unitPrice: 8500,
      amount: 8500,
      description: 'Ingreso de sale-1',
      referenceId: 'sale-1',
      occurredAt: '2026-07-08T16:30:00.000Z',
      createdAt: '2026-07-08T16:30:00.000Z',
    },
  ];

  const brands: StoreState['brands'] = [
    {
      id: 'brand-filar',
      name: 'FilAr',
      materialTypes: [BrandMaterialType.FILAMENT],
      createdAt: '2026-01-10T10:00:00.000Z',
    },
    {
      id: 'brand-printalot',
      name: 'Printalot',
      materialTypes: [BrandMaterialType.FILAMENT],
      createdAt: '2026-01-10T10:00:00.000Z',
    },
    {
      id: 'brand-elegoo',
      name: 'Elegoo',
      materialTypes: [BrandMaterialType.FILAMENT, BrandMaterialType.RESIN],
      createdAt: '2026-01-10T10:00:00.000Z',
    },
    {
      id: 'brand-anycubic',
      name: 'Anycubic',
      materialTypes: [BrandMaterialType.RESIN],
      createdAt: '2026-01-10T10:00:00.000Z',
    },
  ];

  const state: StoreState = {
    generalSettings,
    brands,
    supplies,
    impresos,
    categories,
    products: products.map((product) => ({
      ...product,
      includesPieces:
        product.type === ProductType.COMBO ||
        (product.components?.length ?? 0) > 0,
    })) as Product[],
    customers,
    orders,
    quotes,
    printJobs,
    retailSales,
    treasuryExpenses,
    fairs,
    calendarEntries: [
      {
        id: 'cal-1',
        kind: CalendarEntryKind.EVENT,
        title: 'Feria Plaza España',
        notes: 'Llevar árboles de equilibrio y llaveros.',
        date: '2026-10-31',
        startTime: '11:00',
        endTime: '20:00',
        allDay: false,
        repeat: CalendarRepeat.WEEKLY,
        weekdays: [6, 7],
        notify: CalendarNotify.ONE_DAY,
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T10:00:00.000Z',
      },
    ],
    suppliers: [],
    spools: [],
    supplyMovements: [],
    chatConversations: seedChats.chatConversations,
    chatMessages: seedChats.chatMessages,
    tiendanubeLinks: [],
    tiendanubeCategoryLinks: [],
    characteristics: [],
    photoBackgrounds: [],
  };
  adoptLegacyBrandNames(state);
  adoptLegacySuppliers(state);
  return state;
}

/**
 * Ejemplo de ferias: tres cerradas con el mismo nombre (alimentan «qué llevar»)
 * y una abierta hoy (§26).
 */
function buildSeedFairs(): { fairs: Fair[]; fairSales: RetailSale[] } {
  const closed = [
    { n: 1, date: '2026-09-26', trees: 6, boards: 2, figures: 1 },
    { n: 2, date: '2026-10-10', trees: 9, boards: 3, figures: 2 },
    { n: 3, date: '2026-10-24', trees: 7, boards: 2, figures: 1 },
  ];
  const fairs: Fair[] = [];
  const fairSales: RetailSale[] = [];
  const line = (
    productId: string,
    productName: string,
    quantity: number,
    unitPrice: number,
  ) => ({
    productId,
    productName,
    quantity,
    unitPrice,
    lineTotal: quantity * unitPrice,
  });

  for (const fair of closed) {
    const fairId = `fair-${fair.n}`;
    const items = [
      line('prod-9', 'Pieza de juego (árbol)', fair.trees, 180),
      line('prod-8', 'Tablero árbol de equilibrio', fair.boards, 3200),
      line('prod-1', 'Figura personalizada PLA', fair.figures, 8500),
    ];
    // Un par de ventas por feria: una en efectivo y otra por Mercado Pago.
    const cashItems = items.map((item) => ({ ...item }));
    const mpItems = [line('prod-9', 'Pieza de juego (árbol)', 1, 180)];
    cashItems[0] = line(
      'prod-9',
      'Pieza de juego (árbol)',
      fair.trees - 1,
      180,
    );
    const sales: Array<{
      items: ReturnType<typeof line>[];
      method: PaymentMethod;
      hour: number;
    }> = [
      { items: cashItems, method: PaymentMethod.EFECTIVO, hour: 15 },
      { items: mpItems, method: PaymentMethod.MERCADO_PAGO, hour: 18 },
    ];
    sales.forEach((sale, index) => {
      const total = sale.items.reduce((sum, item) => sum + item.lineTotal, 0);
      // Hora de Argentina (UTC-3) → UTC.
      const soldAt = `${fair.date}T${String(sale.hour + 3).padStart(2, '0')}:00:00.000Z`;
      fairSales.push({
        id: `sale-${fairId}-${index + 1}`,
        items: sale.items,
        total,
        method: sale.method,
        account: defaultAccountForMethod(sale.method),
        fairId,
        soldAt,
        createdAt: soldAt,
      });
    });
    const cashTotal = cashItems.reduce((sum, item) => sum + item.lineTotal, 0);
    fairs.push({
      id: fairId,
      name: 'Feria Plaza España',
      date: fair.date,
      recurring: true,
      calendarEntryId: null,
      status: FairStatus.CLOSED,
      openedAt: `${fair.date}T13:00:00.000Z`,
      openingFloat: 5000,
      closedAt: `${fair.date}T23:00:00.000Z`,
      countedCash: 5000 + cashTotal,
      cashDifference: 0,
      differenceReason: null,
      createdAt: `${fair.date}T10:00:00.000Z`,
      updatedAt: `${fair.date}T23:00:00.000Z`,
    });
  }

  fairs.push({
    id: 'fair-4',
    name: 'Feria Plaza España',
    date: '2026-11-17',
    recurring: true,
    calendarEntryId: null,
    status: FairStatus.OPEN,
    openedAt: '2026-11-17T13:00:00.000Z',
    openingFloat: 5000,
    closedAt: null,
    countedCash: null,
    cashDifference: null,
    differenceReason: null,
    createdAt: '2026-11-10T10:00:00.000Z',
    updatedAt: '2026-11-17T13:00:00.000Z',
  });

  return { fairs, fairSales };
}

/**
 * Ejemplo de chats con fechas relativas a `now`: 3 sin leer, 2 para aprobar
 * y 1 derivado. La sugerencia de Martina trae el presupuesto `quo-4`.
 */
export function buildSeedChats(now: Date): {
  chatConversations: ChatConversation[];
  chatMessages: ChatMessage[];
  quote: Quote;
} {
  const ago = (minutes: number) =>
    new Date(now.getTime() - minutes * 60 * 1000).toISOString();
  const HOUR = 60;
  const DAY = 24 * HOUR;

  const quote: Quote = {
    id: 'quo-4',
    customerId: 'cust-5',
    customerName: 'Martina Paz',
    services: [ServiceType.IMPRESION_3D],
    items: [
      {
        serviceType: ServiceType.IMPRESION_3D,
        productId: 'prod-10',
        productName: 'Árbol de equilibrio (completo)',
        quantity: 10,
        unitPrice: 14500,
      },
    ],
    status: QuoteStatus.BORRADOR,
    total: 145000,
    quotedAt: ago(2 * HOUR + 38),
    createdAt: ago(2 * HOUR + 38),
  };

  const conversation = (
    n: number,
    channel: ChatChannel,
    externalId: string,
    data: Partial<ChatConversation> & { since: number },
  ): ChatConversation => ({
    id: `chat-${n}`,
    channel,
    externalId,
    displayName: data.displayName ?? null,
    displayPhone: data.displayPhone ?? null,
    customerId: data.customerId ?? null,
    handedOff: data.handedOff ?? false,
    agentPaused: data.agentPaused ?? false,
    lastReadAt: data.lastReadAt ?? null,
    createdAt: ago(data.since),
    updatedAt: ago(data.since),
  });

  const chatConversations = [
    conversation(1, ChatChannel.WHATSAPP, '5493515550142', {
      displayName: 'Martina Paz',
      displayPhone: '+54 9 351 555-0142',
      customerId: 'cust-5',
      since: 2 * HOUR + 42,
    }),
    conversation(2, ChatChannel.INSTAGRAM, '17841400000000002', {
      displayName: 'Café Aurora',
      since: 35,
    }),
    conversation(3, ChatChannel.WHATSAPP, '5491155550198', {
      displayName: 'Diego Martínez',
      displayPhone: '+54 9 11 5555-0198',
      handedOff: true,
      agentPaused: true,
      since: HOUR + 10,
    }),
    conversation(4, ChatChannel.WHATSAPP, '541144219087', {
      displayPhone: '+54 11 4421-9087',
      lastReadAt: ago(4 * HOUR + 50),
      since: 5 * HOUR,
    }),
    conversation(5, ChatChannel.MESSENGER, '7310000000000005', {
      displayName: 'Lucía Fernández',
      customerId: 'cust-3',
      lastReadAt: ago(21 * HOUR),
      since: 22 * HOUR,
    }),
    conversation(6, ChatChannel.INSTAGRAM, '17841400000000006', {
      displayName: 'María González',
      customerId: 'cust-1',
      lastReadAt: ago(2 * DAY - 10),
      since: 2 * DAY,
    }),
  ];

  const lines: Array<{
    chat: number;
    minutesAgo: number;
    author: ChatAuthor;
    text: string;
    status?: ChatMessageStatus;
    quoteId?: string;
  }> = [
    {
      chat: 1,
      minutesAgo: 2 * HOUR + 42,
      author: ChatAuthor.CUSTOMER,
      text: 'Hola! ¿Cuánto salen 10 árboles de equilibrio? Los necesito para el 28/11, son para regalar en un evento.',
    },
    {
      chat: 1,
      minutesAgo: 2 * HOUR + 41,
      author: ChatAuthor.AGENT,
      text: '¡Hola Martina! Te armo el presupuesto y te lo confirmo en unos minutos.',
    },
    {
      chat: 1,
      minutesAgo: 2 * HOUR + 38,
      author: ChatAuthor.AGENT,
      status: ChatMessageStatus.SUGGESTED,
      quoteId: 'quo-4',
      text: 'Martina, los 10 árboles de equilibrio salen $145.000 en total ($14.500 cada uno) y llegan para el 28/11. ¿Te lo confirmo?',
    },
    {
      chat: 2,
      minutesAgo: 35,
      author: ChatAuthor.CUSTOMER,
      text: 'Queremos 20 tazas con el logo',
    },
    {
      chat: 2,
      minutesAgo: 34,
      author: ChatAuthor.AGENT,
      status: ChatMessageStatus.SUGGESTED,
      text: '¡Hola! Gracias por escribirnos. ¿Nos pasan el logo en buena calidad y para qué fecha las necesitan? Así les armamos el presupuesto.',
    },
    {
      chat: 3,
      minutesAgo: HOUR + 10,
      author: ChatAuthor.CUSTOMER,
      text: 'Necesito hablar por un reclamo',
    },
    {
      chat: 4,
      minutesAgo: 5 * HOUR,
      author: ChatAuthor.CUSTOMER,
      text: 'Hola, ¿hacen llaveros con nombre?',
    },
    {
      chat: 4,
      minutesAgo: 4 * HOUR + 50,
      author: ChatAuthor.HUMAN,
      text: '¡Hola! Sí, los hacemos. ¿Cuántos necesitás y con qué nombres?',
    },
    {
      chat: 5,
      minutesAgo: 22 * HOUR,
      author: ChatAuthor.CUSTOMER,
      text: 'Gracias, ya me llegaron las remeras. ¡Quedaron hermosas!',
    },
    {
      chat: 5,
      minutesAgo: 21 * HOUR,
      author: ChatAuthor.HUMAN,
      text: '¡Qué bueno, Lucía! Cualquier cosa nos escribís.',
    },
    {
      chat: 6,
      minutesAgo: 2 * DAY,
      author: ChatAuthor.CUSTOMER,
      text: '¿Tienen stock del tablero del árbol de equilibrio?',
    },
    {
      chat: 6,
      minutesAgo: 2 * DAY - 10,
      author: ChatAuthor.HUMAN,
      text: 'Sí, María, tenemos. ¿Te reservo uno?',
    },
  ];

  const chatMessages: ChatMessage[] = lines.map((line, index) => {
    const inbound = line.author === ChatAuthor.CUSTOMER;
    const at = ago(line.minutesAgo);
    return {
      id: `cmsg-${index + 1}`,
      conversationId: `chat-${line.chat}`,
      direction: inbound ? ChatDirection.IN : ChatDirection.OUT,
      author: line.author,
      authorUserId: null,
      text: line.text,
      attachments: [],
      status:
        line.status ??
        (inbound ? ChatMessageStatus.RECEIVED : ChatMessageStatus.SENT),
      externalMessageId: null,
      quoteId: line.quoteId ?? null,
      sentAt: at,
      updatedAt: at,
    };
  });

  return { chatConversations, chatMessages, quote };
}
