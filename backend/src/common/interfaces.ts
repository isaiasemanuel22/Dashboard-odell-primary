import {
  BrandMaterialType,
  CalendarEntryKind,
  CalendarLinkType,
  CalendarNotify,
  CalendarRepeat,
  ChatAuthor,
  ChatChannel,
  ChatDirection,
  ChatMessageStatus,
  ChatStatus,
  CustomerSource,
  CustomerType,
  FairStatus,
  FilamentType,
  OrderStatus,
  PaperType,
  PriceType,
  PrintJobStatus,
  QuoteStatus,
  MachineProfileRole,
  ProductType,
  ResinType,
  PaymentMethod,
  SaleSource,
  SalesChannel,
  ServiceType,
  SupplyCategory,
  TaskType,
  TreasuryAccount,
  TreasuryExpenseCategory,
  TreasuryMovementDirection,
} from './enums';
import type { DashboardPeriod } from './utils/month-range.util';

export type { DashboardPeriod };

export interface Category {
  id: string;
  name: string;
  productTypes: ProductType[];
  /** Categoría principal; hay un solo nivel. */
  parentId?: string | null;
  createdAt: string;
}

export interface Brand {
  id: string;
  name: string;
  materialTypes: BrandMaterialType[];
  createdAt: string;
}

export interface FilamentTypeConfig {
  id: string;
  name: string;
}

export interface ResinTypeConfig {
  id: string;
  name: string;
}

export interface FilamentPriceConfig {
  id: string;
  brandId?: string;
  /** Nombre hidratado desde la tabla de marcas. No es el dato que se guarda. */
  brand?: string;
  /** Id del catálogo `filamentTypes`. */
  filamentTypeId?: string;
  /**
   * Código/slug usado en productos e insumos (p. ej. pla).
   * Se deriva del tipo del catálogo al guardar el precio.
   */
  materialType: FilamentType | string;
  pricePerKg: number;
}

export interface ColorConfig {
  id: string;
  name: string;
  hex: string;
}

export const INDISTINTO_COLOR_ID = 'indistinto';

export interface ResinPriceConfig {
  id: string;
  brandId?: string;
  /** Nombre hidratado desde la tabla de marcas. No es el dato que se guarda. */
  brand?: string;
  /** Id del catálogo `resinTypes`. */
  resinTypeId?: string;
  /**
   * Código/slug usado en productos e insumos (p. ej. estandar).
   * Se deriva del tipo del catálogo al guardar el precio.
   */
  resinType: ResinType | string;
  pricePerLiter: number;
}

export interface PaperPricesPerSqm {
  sublimacion: number;
  dtf: number;
  dtfUv: number;
}

export interface PaperReferenceSheet {
  widthCm: number;
  lengthCm: number;
  price: number;
}

export interface PaperReferenceSheets {
  sublimacion: PaperReferenceSheet;
  dtf: PaperReferenceSheet;
  dtfUv: PaperReferenceSheet;
}

/** Margen de ganancia sobre el costo (%), por tipo de servicio. */
export interface ServiceProfitMargins {
  impresion_3d: number;
  diseno_grafico: number;
  modelado: number;
  estampado: number;
}

/** Descuento por mayor (revendedor): % sobre precio de lista, por áreas. */
export interface WholesaleDiscountSettings {
  enabled: boolean;
  percent: number;
  serviceTypes: ServiceType[];
}

/** Avisos automáticos a Isaías (§28.5): cada uno se prende o apaga. */
export interface AutomaticAlertsSettings {
  ordersDue: boolean;
  lowStock: boolean;
  weeklyReceivables: boolean;
}

/** Herramientas del servidor MCP de Odell (§28.4): cada una se prende o apaga. */
export interface AgentToolsSettings {
  consultar_stock: boolean;
  cotizar_producto: boolean;
  ver_cola: boolean;
  crear_presupuesto: boolean;
  registrar_pago: boolean;
}

/** Agente de atención de Chats (§28.3). */
export interface AttendantSettings {
  enabled: boolean;
  /** Con stock: entrega hoy + estos días corridos. */
  stockDeliveryDays: number;
  /** Sin stock: fecha de la cola + estos días hábiles. */
  deliveryMarginDays: number;
  /** Tope de gasto en USD por mes; al llegar se pausa solo. */
  monthlyBudgetUsd: number;
  /** Cuándo se pausó por llegar al tope; null si no. */
  pausedByBudgetAt: string | null;
}

export interface PowerConsumptionConfig {
  id: string;
  name: string;
  watts: number;
}

export interface MachineCostConfig {
  id: string;
  name: string;
  costPerHour: number;
}

export interface MachineProfile {
  id: string;
  /** Nombre del equipo */
  name: string;
  role: MachineProfileRole;
  watts: number;
  costPerHour: number;
  /** Ausente = aplica a todos los tipos de producto */
  productType?: ProductType;
  /** Insumo usado en lavado (rol wash). */
  washSupplyId?: string;
  /** ml de insumo que carga el baño de lavado. */
  consumptionMl?: number;
  /** Cuántas piezas se lavan con el mismo baño antes de cambiar el insumo. */
  washBathUses?: number;
  /** Solo role=print: aparece en la cola de impresoras. */
  queueEnabled?: boolean;
  /** Solo role=print: horas de jornada (default 16). */
  workHoursPerDay?: number;
  /** Solo role=print: 0=dom..6=sáb (default lun–sáb). */
  workWeekdays?: number[];
  /** Solo role=print: inicio de jornada "HH:mm" (default "08:00"). */
  workStartHour?: string;
  /** Solo role=print: tipo de AMS (ej. "AMS lite"). */
  amsType?: string;
  /** Solo role=print: hasta 4 ids de ColorConfig; null = ranura vacía. */
  amsSlots?: (string | null)[];
  /** Solo role=print: perfil usado para costear productos de ese productType. */
  costBase?: boolean;
}

export interface GeneralSettings {
  electricityCostPerKwh: number;
  /** % sobre material + energía + máquina, aplicado al costo de producto. */
  errorMarginPercent: number;
  powerConsumptions: PowerConsumptionConfig[];
  machineCosts: MachineCostConfig[];
  machineProfiles: MachineProfile[];
  laborCostPerHour: number;
  /** Tarifa horaria de modelado 3D. */
  modelingRatePerHour: number;
  /** Tarifa horaria de diseño gráfico. */
  graphicDesignRatePerHour: number;
  profitMargins: ServiceProfitMargins;
  wholesaleDiscount: WholesaleDiscountSettings;
  automaticAlerts: AutomaticAlertsSettings;
  agentTools: AgentToolsSettings;
  attendant: AttendantSettings;
  paperPricesPerSqm: PaperPricesPerSqm;
  paperReferenceSheets: PaperReferenceSheets;
  filamentPrices: FilamentPriceConfig[];
  resinPrices: ResinPriceConfig[];
  /** Precio $/kg por tipo; usado al costear productos FDM (sin marca). */
  filamentTypeAverages: Partial<Record<FilamentType, number>>;
  /** Precio $/L por tipo; usado al costear productos resina (sin marca). */
  resinTypeAverages: Partial<Record<string, number>>;
  colors: ColorConfig[];
  /** Catálogo editable de tipos de filamento (Ajustes). */
  filamentTypes: FilamentTypeConfig[];
  /** Catálogo editable de tipos de resina (Ajustes). */
  resinTypes: ResinTypeConfig[];
  /** Integraciones (v6, §29). */
  integrations: IntegrationsSettings;
}

/** Solo factura C (monotributo, §29.4). */
export type InvoiceType = 'C';

export interface SaleInvoice {
  type: InvoiceType;
  /** Formato `0003-00000041`. */
  number: string;
  issuedAt: string;
}

export interface IntegrationsSettings {
  mercadoPago: { feePercent: number };
  arca: { pointOfSale: number | null; annualCap: number | null };
}

export type OrderActivityKind = 'whatsapp' | 'invoice';

export interface OrderActivityEntry {
  id: string;
  at: string;
  kind: OrderActivityKind;
  detail: string;
  templateId?: string;
  /** `send`: mandado por Meta desde Odell; `copy`: copiado al portapapeles. */
  via?: 'send' | 'copy';
}

export interface Impreso {
  id: string;
  name: string;
  paperType: PaperType;
  widthCm: number;
  lengthCm?: number;
  heightCm: number;
  updatedAt: string;
}

export interface ImpresoWithCost extends Impreso {
  areaSqm: number;
  paperCost: number;
}

export type CreateImpresoDto = Omit<Impreso, 'id' | 'updatedAt'>;
export type UpdateImpresoDto = Partial<CreateImpresoDto>;

export interface SupplyPriceHistoryEntry {
  at: string;
  unitPrice: number;
}

export interface CharacteristicOption {
  id: string;
  label: string;
}

/** Característica de productos e insumos (Talle, Tela…), §31. */
export interface Characteristic {
  id: string;
  name: string;
  /** En el orden elegido. */
  options: CharacteristicOption[];
  forSupplies: boolean;
  forProducts: boolean;
  chosenOnSale: boolean;
  createdAt: string;
}

/** Fondo cargado por el equipo para el editor de fotos (§32). */
export interface PhotoBackground {
  id: string;
  name: string;
  url: string;
  createdAt: string;
}

export interface SupplyCharacteristic {
  characteristicId: string;
  optionId: string;
}

/** Referencia a una opción; `color` es un characteristicId reservado (§31). */
export interface OptionRef {
  characteristicId: string;
  optionId: string;
}

/** Elección de una línea, con la foto de los nombres para el historial. */
export interface SelectedCharacteristic extends OptionRef {
  name: string;
  label: string;
}

export interface ProductCharacteristic {
  characteristicId: string;
  optionIds: string[];
  separatesStock: boolean;
  /** Sigue a la familia del insumo: las opciones nuevas se suman solas (§31). */
  allOptions?: boolean;
}

export interface VariantStockCell {
  /** Solo las características que separan stock, una opción de cada una. */
  options: OptionRef[];
  quantity: number;
}

export interface VariantPrice {
  options: { characteristicId: string; optionIds: string[] }[];
  price: number;
}

export interface Supply {
  id: string;
  name: string;
  category: SupplyCategory;
  filamentType?: FilamentType;
  resinType?: ResinType | string;
  brandId?: string;
  /** Nombre hidratado desde la tabla de marcas. No es el dato que se guarda. */
  brand?: string;
  unit: string;
  quantity: number;
  minStock: number;
  unitPrice: number;
  priceFromSettings: boolean;
  /** Texto libre legacy; se mantiene sincronizado con el nombre del proveedor. */
  supplier?: string;
  /** Id de la colección `suppliers`. */
  supplierId?: string;
  /** Peso por bobina en gramos (filamentos; default 1000 si null). */
  spoolGrams?: number | null;
  colorId?: string;
  /** Historial del precio unitario (precio NUEVO en cada cambio). Máx. 50. */
  priceHistory?: SupplyPriceHistoryEntry[];
  /** Una opción por característica (§31). */
  characteristics?: SupplyCharacteristic[];
  /** Solo en las respuestas de la API: nunca se guarda. */
  characteristicsLabel?: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  /** Demora de entrega en días hábiles (lun–vie), 0..60. Default 3. */
  leadTimeBusinessDays: number;
  contact?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type SpoolLocation =
  | { kind: 'printer'; printerId: string; slot: number }
  | { kind: 'shelf'; text: string };

export interface Spool {
  id: string;
  /** Código correlativo global, ej. B-01. Nunca se reutiliza. */
  code: string;
  supplyId: string;
  initialGrams: number;
  remainingGrams: number;
  location: SpoolLocation;
  openedAt: string;
  finishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SupplyMovementReason =
  | 'task'
  | 'failure'
  | 'purchase'
  | 'purchase_revert'
  | 'adjust'
  | 'spool_finish'
  | 'delivery';

export interface SupplyMovement {
  id: string;
  supplyId: string;
  /** Delta en la unidad del supply. */
  delta: number;
  /** Delta en gramos cuando aplica (filamento). */
  grams?: number;
  reason: SupplyMovementReason;
  jobId?: string;
  spoolId?: string;
  at: string;
  userId?: string;
}

export interface ConsumedSpoolLine {
  spoolId: string;
  code: string;
  grams: number;
}

export interface CostBreakdown {
  materialCost: number;
  /** Costo de purga AMS (FDM). Separado del material; entra al margen de error. */
  purgeCost?: number;
  energyCost: number;
  machineCost: number;
  errorMarginCost: number;
  laborCost: number;
  totalCost: number;
}

export interface CalculateCostDto {
  type: ProductType;
  grams?: number;
  /** Gramos de purga AMS por unidad (FDM). No suman a `grams`. */
  purgeGrams?: number | null;
  printTimeHours?: number;
  workTimeHours?: number;
  washMinutes?: number;
  cureMinutes?: number;
  pressMinutes?: number;
  quantity?: number;
  brand?: string;
  filamentType?: FilamentType;
  filaments?: FdmFilamentLine[];
  resinType?: ResinType | string;
  paperType?: PaperType;
  widthCm?: number;
  heightCm?: number;
  estampadoPrints?: EstampadoPrintSpec[];
  estampadoPressCycles?: EstampadoPressCycle[];
  estampadoSupplies?: EstampadoSupplyLine[];
  /** Packaging (§27): misma forma que los insumos. */
  packagingSupplies?: EstampadoSupplyLine[];
  /** Impresora preferida del producto: perfil print para luz/máquina si es válido. */
  preferredPrinterId?: string | null;
}

export interface ImpresoCostPreview {
  areaSqm: number;
  paperCost: number;
}

export interface ProductPricingInput {
  type: ProductType;
  components?: ProductComponent[];
  assemblyTimeHours?: number;
  suggestedPrice?: number | null;
  /** % de ganancia guardado del proceso (§16.6). */
  processMarginPercent?: number | null;
  price?: number;
  cost?: number;
  grams?: number;
  purgeGrams?: number | null;
  printTimeHours?: number;
  workTimeHours?: number;
  washMinutes?: number;
  cureMinutes?: number;
  pressMinutes?: number;
  quantity?: number;
  brand?: string;
  filamentType?: FilamentType;
  filaments?: FdmFilamentLine[];
  resinType?: ResinType | string;
  paperType?: PaperType;
  widthCm?: number;
  heightCm?: number;
  estampadoPrints?: EstampadoPrintSpec[];
  estampadoPressCycles?: EstampadoPressCycle[];
  estampadoSupplies?: EstampadoSupplyLine[];
  /** Packaging (§27): misma forma que los insumos. */
  packagingSupplies?: EstampadoSupplyLine[];
  includesPieces?: boolean;
  /** Combo: suma además el packaging de cada pieza × cantidad (§27.4). */
  sumPiecesPackaging?: boolean;
  /** Impresora preferida del producto: perfil print para luz/máquina si es válido. */
  preferredPrinterId?: string | null;
}

export interface ProductPricingResult {
  cost: number;
  price: number;
  profit: number;
  marginPercent: number;
  /** Margen configurado en Ajustes → Ganancias (% sobre costo). */
  configuredMarginPercent?: number;
  breakdown: CostBreakdown | null;
  /**
   * Costo del proceso que lleva el margen: material, purga, luz y máquina, sin
   * margen de error, mano de obra, insumos ni packaging (§16.1.1).
   */
  processCost?: number;
  /** Mano de obra + error del proceso + precio de insumos y de packaging (lo que no lleva el margen). */
  nonProcessPrice?: number;
}

/** Campos de pricing devueltos por GET /products/pricing-fields. */
export interface ProductPricingFields {
  id: string;
  price: number;
  cost: number;
  profit: number;
  updatedAt: string;
}

export interface ProductComponent {
  productId: string;
  quantity: number;
  colorId?: string;
  /** % de ganancia guardado de la pieza (§16.6); null/ausente = su precio de lista sin packaging. */
  marginPercent?: number | null;
}

export interface ProductBase {
  /** Vino de Tiendanube y falta completar el costo (§29.6). Solo lectura. */
  costPending?: boolean;
  id: string;
  name: string;
  /** Texto libre del catálogo. No es obligatorio. */
  description?: string;
  images: string[];
  attachments: ProductAttachment[];
  updatedAt: string;
  price: number;
  cost: number;
  profit: number;
  /** Costo del proceso que lleva el margen (sin error, mano de obra, insumos ni packaging); lo calcula el backend al leer. */
  processCost?: number;
  /** Mano de obra + error del proceso + precio de insumos y de packaging; lo calcula el backend al leer. */
  nonProcessPrice?: number;
  /** Precio manual del catálogo; si está seteado, no se pisa al recalcular. */
  suggestedPrice?: number | null;
  /** % de ganancia guardado del proceso (§16.6); null = margen del área. */
  processMarginPercent?: number | null;
  /** Descuento propio: `price` es la lista; venta = lista − descuento. Uno solo. */
  discountPercent?: number | null;
  discountAmount?: number | null;
  categoryIds: string[];
  type: ProductType;
  size: string;
  /** Visible en el catálogo general; los internos siguen disponibles en piezas y presupuestos */
  published: boolean;
  /** Si true, el costo se calcula desde piezas incluidas en lugar de producción directa */
  includesPieces: boolean;
  /** Packaging del producto (§27). */
  packagingSupplies?: EstampadoSupplyLine[];
  /** Solo combos / productos con piezas: suma el packaging de las piezas. */
  sumPiecesPackaging?: boolean;
  components: ProductComponent[];
  assemblyTimeHours: number;
  /** Unidades terminadas en stock físico. */
  stock?: number;
  /** Disponible para nuevas operaciones. No se persiste. */
  stockOverview?: ProductStockOverview;
  /** Características del producto (§31); ausente = sin características. */
  characteristics?: ProductCharacteristic[];
  variantStock?: VariantStockCell[];
  variantPrices?: VariantPrice[];
  /** Calculado al leer; no se persiste. */
  variantAvailability?: (ProductStockOverview & { options: OptionRef[] })[];
  /** Calculado al leer; no se persiste. */
  supplyPricing?: SupplyPricingEntry[];
}

/** Diferencia de costo y de precio de lista por usar el insumo de lo elegido (§31). */
export interface SupplyPricingEntry {
  options: OptionRef[];
  cost: number;
  price: number;
}

export interface Product3D extends ProductBase {
  type: ProductType.FDM | ProductType.RESINA;
  grams: number;
  printTimeHours: number;
  workTimeHours: number;
  washMinutes?: number;
  cureMinutes?: number;
  brandId?: string;
  /** Nombre hidratado desde la tabla de marcas. No es el dato que se guarda. */
  brand?: string;
  filamentType?: FilamentType;
  filaments?: FdmFilamentLine[];
  /**
   * Gramos de purga del AMS por unidad (FDM). No entran en `grams`
   * (suma de filas) pero sí al costo y al consumo de stock.
   */
  purgeGrams?: number | null;
  /** Cambios de color del modelo (informativo; suele venir del .3mf). */
  colorChanges?: number | null;
  /**
   * Id de impresora FDM con cola preferida. Si la impresora ya no existe o
   * no tiene cola, al leer se trata como «Cualquiera» (null).
   */
  preferredPrinterId?: string | null;
  resinType?: ResinType | string;
  colorId?: string;
  /** Insumos del producto. Mismo contrato que el estampado: supplyId + cantidad. */
  supplies?: EstampadoSupplyLine[];
}

export interface EstampadoPrintSpec {
  id: string;
  paperType: PaperType;
  impresoId?: string;
  widthCm?: number;
  lengthCm?: number;
  heightCm?: number;
  /** Cantidad de impresos de esta medida/tipo (default 1). */
  quantity?: number;
  label?: string;
}

export interface EstampadoPressCycle {
  id: string;
  /** Minutos por bajada (ciclo de plancha). */
  pressMinutes: number;
  /** Cantidad de bajadas con esa duración. */
  bajadas: number;
  label?: string;
}

export interface EstampadoSupplyLine {
  id: string;
  supplyId: string;
  quantity: number;
  label?: string;
  colorId?: string;
  /** % de ganancia guardado del ítem (§16.6); null/ausente = el por defecto. */
  marginPercent?: number | null;
  /** «Solo XXL»: siempre este insumo. Ausente = el del talle vendido (§31). */
  fixed?: boolean;
}

export interface FdmFilamentLine {
  id: string;
  filamentType: FilamentType;
  grams: number;
  brandId?: string;
  /** Nombre hidratado desde la tabla de marcas. No es el dato que se guarda. */
  brand?: string;
  label?: string;
  colorId?: string;
}

export interface ProductAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
}

export interface ProductEstampado extends ProductBase {
  type: ProductType.ESTAMPADO;
  workTimeHours?: number;
  prints: EstampadoPrintSpec[];
  pressCycles: EstampadoPressCycle[];
  supplies: EstampadoSupplyLine[];
  /** @deprecated Migrado a `prints` / `pressCycles`. */
  pressMinutes?: number;
  paperType?: PaperType;
  impresoId?: string;
  widthCm?: number;
  heightCm?: number;
}

export interface ProductCombo extends ProductBase {
  type: ProductType.COMBO;
  /** Insumos propios del combo (cajas, bolsas, moños…): entran al costo (§16.1.3). */
  supplies?: EstampadoSupplyLine[];
}

export type Product = Product3D | ProductEstampado | ProductCombo;

export interface Customer {
  id: string;
  name: string;
  /** Vacío si el cliente no dejó correo. */
  email: string;
  phone: string;
  company?: string;
  /** Particular | Empresa | Revendedor; datos viejos se leen como particular. */
  type: CustomerType;
  /** Compra mínima mayorista (pesos, >= 0); solo aplica a revendedor. */
  wholesaleMinimum?: number;
  /** CUIT opcional, normalizado XX-XXXXXXXX-X. */
  taxId?: string;
  /** Cómo llegó el cliente. */
  source?: CustomerSource;
  createdAt: string;
}

export interface OrderItem {
  serviceType: ServiceType;
  productId?: string;
  productName: string;
  /** Lo elegido del producto (§31). */
  characteristics?: SelectedCharacteristic[];
  quantity: number;
  /** Precio que se cobra (lista o mayorista ya aplicado). */
  unitPrice: number;
  /**
   * Precio de lista de la línea cuando se aplicó mayorista.
   * Ausente = unitPrice es de lista (o no hubo descuento en esa línea).
   */
  listUnitPrice?: number;
  /** Precio unitario editado a mano (persistido). */
  unitPriceManual?: boolean;
  /** Costo unitario al cotizar (snapshot persistido). */
  unitCost?: number;
  includesPrint?: boolean;
  printPaperType?: PaperType;
  printWidthCm?: number;
  printLengthCm?: number;
  printImpresoId?: string;
  designUnitPrice?: number;
  printTimeHours?: number;
  grams?: number;
  filamentType?: FilamentType;
  /** Impresión 3D manual: fdm | resina. */
  printProcess?: 'fdm' | 'resina';
  /** Impresión 3D manual (o catálogo copiado): tipo de resina. */
  resinType?: ResinType | string;
  /** Impresión 3D (resina): minutos de lavado cotizados. */
  washMinutes?: number;
  /** Impresión 3D (resina): minutos de curado cotizados. */
  cureMinutes?: number;
  /** Impresión 3D: filamentos/colores del desglose. */
  filaments?: FdmFilamentLine[];
  /** Impresión 3D: horas de mano de obra del desglose. */
  workTimeHours?: number;
  /** Impresión 3D: nota de mano de obra. */
  laborNote?: string;
  /** Presupuesto/pedido estampado personalizado (sin producto de catálogo). */
  estampadoPrints?: EstampadoPrintSpec[];
  estampadoPressCycles?: EstampadoPressCycle[];
  estampadoSupplies?: EstampadoSupplyLine[];
  /** Packaging (§27): misma forma que los insumos. */
  packagingSupplies?: EstampadoSupplyLine[];
  budgetedHours?: number;
  /** Diseño/modelado: cobro por horas o precio fijo. */
  chargeMode?: 'hours' | 'fixed';
  workKind?: string;
  deliverables?: string[];
  includesRevisions?: boolean;
  needsClientProduct?: boolean;
  linkPrint?: boolean;
  deliveredQuantity?: number;
  reservedQuantity?: number;
  productionRequiredQuantity?: number;
  producedQuantity?: number;
  deliveredFromProductionQuantity?: number;
}

export type OrderStatusChangeSource = 'manual' | 'auto';

export interface OrderStatusHistoryEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedAt: string;
  source: OrderStatusChangeSource;
}

export type OrderPriceChangeTrigger =
  | 'settings'
  | 'supply_price'
  | 'product_update'
  | 'bulk_price'
  | 'discount_change'
  | 'loss_sale';

export interface OrderPriceHistoryEntry {
  id: string;
  changedAt: string;
  trigger: OrderPriceChangeTrigger;
  itemIndex: number;
  productId: string;
  productName: string;
  previousUnitPrice: number;
  newUnitPrice: number;
  previousOrderTotal: number;
  newOrderTotal: number;
  /** El usuario dejó el precio acordado. No cambia el total del pedido. */
  kept?: boolean;
  /** Solo trigger discount_change: descuento anterior y nuevo, ya formateados. */
  previousDiscountLabel?: string;
  newDiscountLabel?: string;
  /** Solo trigger loss_sale: código del motivo y nota. */
  lossReason?: string;
  lossReasonNote?: string;
}

export interface Order {
  id: string;
  customerId: string | null;
  customerName: string;
  services: ServiceType[];
  items: OrderItem[];
  status: OrderStatus;
  total: number;
  /** Lista | Mayorista; datos viejos se leen como lista. */
  priceType?: PriceType;
  /** Si el mayorista efectivamente se aplicó. Datos viejos → false. */
  wholesaleApplied?: boolean;
  /** Canal de venta (opcional). */
  salesChannel?: SalesChannel;
  /** uid de Firebase de quien puede mover las tareas de este pedido. */
  responsibleUserId?: string;
  discountPercent?: number;
  discountAmount?: number;
  /** Motivo de venta a pérdida (código) y nota. */
  lossReason?: string;
  lossReasonNote?: string;
  description?: string;
  /** Archivos e imágenes de referencia (máx. 10). */
  attachments?: ProductAttachment[];
  notes?: string;
  createdAt: string;
  dueDate: string;
  statusHistory?: OrderStatusHistoryEntry[];
  priceHistory?: OrderPriceHistoryEntry[];
  deliveryHistory?: OrderDeliveryHistoryEntry[];
  payments?: OrderPayment[];
  invoice?: SaleInvoice;
  activityHistory?: OrderActivityEntry[];
  /** Lo creó el agente de atención desde Chats (§28.3). */
  createdByAgent?: boolean;
}

export interface OrderPayment {
  id: string;
  amount: number;
  deposit: boolean;
  createdAt: string;
  /** Medio de pago; datos viejos se leen como efectivo. */
  method?: PaymentMethod;
  /** Cuenta donde entra el dinero; default según el medio. */
  account?: TreasuryAccount;
  /** Comisión del medio en pesos. */
  fee?: number;
  /** Si está anulado deja de contar en saldo, cobrado y caja. */
  voidedAt?: string;
  voidReason?: string;
}

export type QuoteItem = Omit<
  OrderItem,
  | 'deliveredQuantity'
  | 'reservedQuantity'
  | 'productionRequiredQuantity'
  | 'producedQuantity'
  | 'deliveredFromProductionQuantity'
>;

export interface Quote {
  id: string;
  customerId: string | null;
  customerName: string;
  services: ServiceType[];
  items: QuoteItem[];
  status: QuoteStatus;
  total: number;
  /** Lista | Mayorista; datos viejos se leen como lista. */
  priceType?: PriceType;
  /** Si el mayorista efectivamente se aplicó. Datos viejos → false. */
  wholesaleApplied?: boolean;
  /** Canal de venta (opcional). */
  salesChannel?: SalesChannel;
  discountPercent?: number;
  discountAmount?: number;
  /** Motivo de venta a pérdida (código) y nota. */
  lossReason?: string;
  lossReasonNote?: string;
  description?: string;
  /** Archivos e imágenes de referencia (máx. 10). */
  attachments?: ProductAttachment[];
  quotedAt: string;
  createdAt: string;
  orderId?: string;
}

export interface OrderDeliveryLine {
  orderItemIndex: number;
  quantity: number;
}

export interface OrderDeliveryHistoryEntry {
  id: string;
  deliveredAt: string;
  items: OrderDeliveryLine[];
}

export interface OrderPriceNotice {
  itemIndex: number;
  productId: string;
  productName: string;
  agreedUnitPrice: number;
  currentUnitPrice: number;
}

export interface OrderOverview {
  order: Order;
  tasks: PrintJob[];
  alerts?: OrderAlert[];
  priceNotices?: OrderPriceNotice[];
  /** Presupuesto del que salió el pedido (quote.orderId === order.id). */
  sourceQuote?: { id: string };
}

export interface OrderAlert {
  code: string;
  message: string;
  severity: 'info' | 'warning' | 'error';
  itemIndex?: number;
}

export interface ProductStockOverview {
  physical: number;
  reserved: number;
  available: number;
}

export interface ProductOverview {
  product: Product;
  categories: Category[];
  catalogProducts: Product[];
  stock: ProductStockOverview;
}

export interface PrintJobsBoard {
  jobs: PrintJob[];
  orderStatuses: Record<string, OrderStatus>;
}

export interface ReferenceData {
  customers: Customer[];
  categories: Category[];
  products: Product[];
}

export interface PrintJobFailure {
  id: string;
  at: string;
  userId?: string;
  pieces: number;
  grams: number;
  hours: number;
  reason: 'despegue' | 'enredo' | 'corte_luz' | 'atasco' | 'otro';
  cost: number;
}

export interface PrintJobConsumptionSpoolLine {
  spoolId: string;
  code: string;
  grams: number;
  remainingAfter: number;
}

export interface PrintJobConsumptionLine {
  supplyId: string | null;
  name: string;
  /** Etiqueta del requisito (ej. «PLA · 20 g por unidad»), si aporta. */
  requirementLabel?: string | null;
  quantity: number;
  unit: string;
  remaining: number | null;
  kind: 'material' | 'failure';
  /** Color del insumo resuelto (catálogo), si aplica. */
  colorId?: string | null;
  colorHex?: string | null;
  /** Reparto previsto por bobina (dryRun de allocate). */
  spools?: PrintJobConsumptionSpoolLine[];
}

export interface PrintJob {
  id: string;
  orderId: string;
  /** Índice de la línea en order.items que originó la tarea. */
  orderItemIndex: number;
  customerName: string;
  productName: string;
  productId?: string;
  /** `''` cuando la tarea interna no tiene área designada. */
  type: ServiceType | '';
  taskType?: TaskType;
  quantity?: number;
  status: PrintJobStatus;
  /** Si true, la tarea está en el tablero de trabajo activo. */
  active: boolean;
  priority: number;
  machine: string;
  estimatedHours: number;
  dueDate: string;
  startedAt?: string;
  completedAt?: string;
  archived?: boolean;
  blockedReason?: string;
  responsibleUserId?: string;
  suppliesAvailableNotifiedAt?: string;
  /** Reemplazos de material para esta tarea. No cambian el producto. */
  supplyReplacements?: SupplyReplacement[];
  /** Id de MachineProfile (role=print, queueEnabled). null/ausente = sin asignar. */
  printerId?: string | null;
  /** Orden manual dentro de la cola de esa impresora (0..n-1). */
  queuePosition?: number | null;
  notes?: string;
  actualHours?: number | null;
  /** Si está seteado, `priority` = este valor; si no, se calcula por dueDate. */
  priorityOverride?: number | null;
  /** Prioridad por dueDate sin override (solo respuesta API). */
  calculatedPriority?: number;
  /** Solo respuesta API de «Preparar pedido»: si ya hay algo para preparar (§12.4). */
  prepareReadiness?: { canStart: boolean; waitingReason?: string };
  /** Si true, el sync del pedido no pisa responsibleUserId. */
  responsibleManual?: boolean;
  failures?: PrintJobFailure[];
  /** Id de la tarea original si esta es una reimpresión por falla. */
  reprintOfJobId?: string | null;
  /** Momento en que se descontó stock al terminar (una sola vez). */
  consumedAt?: string | null;
  /** Bobinas de las que se descontó al terminar (JSON nullable). */
  consumedSpools?: ConsumedSpoolLine[];
}

export interface SupplyReplacement {
  requirementKey: string;
  supplyId: string;
}

export interface SupplyShortageLine {
  key: string;
  label: string;
  category: SupplyCategory;
}

export interface SupplyReplacementCandidate {
  id: string;
  name: string;
  category: SupplyCategory;
  detail: string;
}

export interface SupplyShortageReport {
  missing: SupplyShortageLine[];
  candidates: SupplyReplacementCandidate[];
}

export interface UpdatePrintJobDto {
  status?: PrintJobStatus;
  active?: boolean;
  responsibleUserId?: string | null;
  supplyReplacements?: SupplyReplacement[];
  notes?: string | null;
  actualHours?: number | null;
  priority?: 'alta' | 'normal';
  blockedReason?: string;
}

/** Quién intenta mover una tarea. `userId` es el uid de Firebase. */
export interface PrintJobActor {
  userId?: string;
  isAdmin?: boolean;
}

export interface RetailSaleItem {
  characteristics?: SelectedCharacteristic[];
  productId?: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface RetailSale {
  id: string;
  items: RetailSaleItem[];
  total: number;
  discountPercent?: number;
  discountAmount?: number;
  /** Motivo de venta a pérdida (código) y nota. */
  lossReason?: string;
  lossReasonNote?: string;
  notes?: string;
  method?: PaymentMethod;
  account?: TreasuryAccount;
  /** Comisión del medio de pago en pesos (ausente = 0). */
  fee?: number;
  invoice?: SaleInvoice;
  /** Feria donde se vendió (§26); sin feria es venta de mostrador común. */
  fairId?: string;
  soldAt: string;
  createdAt: string;
}

export type CreateRetailSaleItemDto = {
  characteristics?: SelectedCharacteristic[] | OptionRef[];
  productId?: string;
  productName?: string;
  quantity: number;
  unitPrice: number;
};

export type CreateRetailSaleDto = {
  items: CreateRetailSaleItemDto[];
  notes?: string;
  soldAt?: string;
  discountPercent?: number;
  discountAmount?: number;
  lossReason?: string;
  lossReasonNote?: string;
  method?: PaymentMethod;
  account?: TreasuryAccount;
  /** Comisión del medio de pago en pesos (≥ 0, ≤ total). */
  fee?: number;
  fairId?: string;
};

export type UpdateRetailSaleDto = Partial<CreateRetailSaleDto>;

export interface SaleEntryItem {
  characteristics?: SelectedCharacteristic[];
  productId?: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  /** Costo unitario guardado en la línea del pedido (snapshot). */
  unitCost?: number;
  lineTotal: number;
  serviceType?: ServiceType;
  printTimeHours?: number;
  grams?: number;
  filamentType?: FilamentType;
  workTimeHours?: number;
  printProcess?: 'fdm' | 'resina';
  resinType?: ResinType | string;
  washMinutes?: number;
  cureMinutes?: number;
}

export type ProfitArea =
  | ServiceType.IMPRESION_3D
  | ServiceType.DISENO_GRAFICO
  | ServiceType.MODELADO
  | ServiceType.ESTAMPADO;

export interface AreaProfitSourceBreakdown {
  revenue: number;
  cost: number;
  profit: number;
}

/** Ventas cuyo ítem no se pudo asignar a un área (sin producto ni servicio). */
export const UNASSIGNED_PROFIT_AREA = 'sin_area' as const;

export interface AreaProfitBalance {
  area: ProfitArea | typeof UNASSIGNED_PROFIT_AREA;
  revenue: number;
  cost: number;
  profit: number;
  /** Comisiones de los cobros, repartidas como el ingreso. */
  fees: number;
  /** Ganancia menos comisiones. */
  netProfit: number;
  retail: AreaProfitSourceBreakdown;
  orders: AreaProfitSourceBreakdown;
}

export interface SaleEntry {
  id: string;
  source: SaleSource;
  saleId: string;
  customerName?: string;
  items: SaleEntryItem[];
  total: number;
  cost: number;
  profit: number;
  soldAt: string;
  notes?: string;
  orderId?: string;
  retailSaleId?: string;
  /** Canal del pedido; ausente en mostrador o pedidos sin canal. */
  salesChannel?: SalesChannel;
  /** Pedido → su canal o `sin_canal`; mostrador → `mostrador`; feria → `feria`. */
  channel: SalesChannel | 'sin_canal';
  fees: number;
  netProfit: number;
  paymentMethods: PaymentMethod[];
  invoice?: SaleInvoice;
  fairId?: string;
  editable: boolean;
}

export interface SalesStats {
  monthlyRevenue: number;
  monthlyCost: number;
  monthlyProfit: number;
  monthlyOrdersRevenue: number;
  monthlyRetailRevenue: number;
  monthlyOrdersCost: number;
  monthlyRetailCost: number;
  monthlyOrdersProfit: number;
  monthlyRetailProfit: number;
  monthlyOrdersCount: number;
  monthlyRetailCount: number;
  profitByArea: AreaProfitBalance[];
  monthlyFees: number;
  /** Comisiones de las ventas de mostrador/feria del mes. */
  monthlyRetailFees: number;
  /** Comisiones de los pedidos entregados del mes. */
  monthlyOrdersFees: number;
  /** Ganancia neta (menos comisiones) de mostrador/feria. */
  monthlyRetailNetProfit: number;
  /** Ganancia neta (menos comisiones) de pedidos. */
  monthlyOrdersNetProfit: number;
  monthlyNetProfit: number;
  invoicedRevenue: number;
  invoicedCount: number;
  uninvoicedRevenue: number;
  uninvoicedCount: number;
  last12MonthsInvoicedRevenue: number;
  annualInvoiceCap: number | null;
}

export interface SalesOverview {
  stats: SalesStats;
  entries: SaleEntry[];
}

export interface MonthlyTrendPoint {
  month: string;
  label: string;
  ordersCount: number;
  revenue: number;
  /** Cobrado en el mes (pagos netos + mostrador), mismo criterio que profitability.collected. */
  collected: number;
}

export type DashboardRankBy = 'profit' | 'markup' | 'units';

export interface DashboardProfitabilityChannel {
  channel: string;
  sold: number;
  cost: number;
  profit: number;
  markupPercent: number | null;
}

export interface DashboardProfitabilityRankingItem {
  productId: string;
  productName: string;
  units: number;
  profitPerUnit: number;
  markupPercent: number | null;
  totalProfit: number;
  mainChannel: string;
  fixedPrice: boolean;
}

export interface DashboardMarginAlert {
  productId: string;
  name: string;
  price: number;
  cost: number;
  /** Margen total ((precio de venta − costo total) ÷ costo total): lo que se muestra. */
  totalMarginPercent: number | null;
  priceForTarget: number;
  /** Precio de venta vigente (con descuento propio). */
  salePrice: number;
  fixedPrice: boolean;
}

export interface DashboardProfitability {
  period: DashboardPeriod;
  from: string;
  to: string;
  sold: number;
  collected: number;
  fees: number;
  netProfit: number;
  receivable: number;
  receivableOrders: number;
  byChannel: DashboardProfitabilityChannel[];
  ranking: DashboardProfitabilityRankingItem[];
  marginAlerts: DashboardMarginAlert[];
}

export type DashboardNotificationType = 'info' | 'warning' | 'success';

export type DashboardNotificationKind =
  'order' | 'stock' | 'queue' | 'calendar' | 'other';

export interface DashboardNotification {
  id: string;
  type: DashboardNotificationType;
  kind: DashboardNotificationKind;
  title: string;
  message: string;
  route?: string;
  areas?: ServiceType[];
}

export interface ClientReceivableOrder {
  id: string;
  amount: number;
  total: number;
  deliveredAt: string;
  summary: string;
}

export interface ClientReceivable {
  customerId: string;
  customerName: string;
  phone?: string;
  company?: string;
  amount: number;
  orders: ClientReceivableOrder[];
}

/** Insumo con stock bajo: mismo criterio que el KPI (quantity <= minStock). */
export interface DashboardLowStockItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  minStock: number;
}

export interface DashboardStats {
  totalOrders: number;
  pendingOrders: number;
  overdueOrders: number;
  /** Atrasados que todavía están en estado pendiente. */
  overduePendingOrders: number;
  inProductionOrders: number;
  monthlyRevenue: number;
  walletBalance: number;
  clientDebt: number;
  receivables: ClientReceivable[];
  activePrintJobs: number;
  queuedPrintJobs: number;
  totalCustomers: number;
  lowStockMaterials: number;
  /** Misma lista que alimenta lowStockMaterials (quantity <= minStock). */
  lowStockItems: DashboardLowStockItem[];
  ordersByType: { type: ServiceType; count: number }[];
  recentOrders: Order[];
  monthlyTrend: MonthlyTrendPoint[];
  notifications: DashboardNotification[];
  profitability: DashboardProfitability;
}

export interface TreasuryExpense {
  id: string;
  direction: TreasuryMovementDirection;
  category: TreasuryExpenseCategory;
  name: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  description?: string;
  referenceId?: string;
  /** Cuenta afectada; datos viejos → caja. */
  account?: TreasuryAccount;
  voidedAt?: string;
  voidReason?: string;
  occurredAt: string;
  createdAt: string;
}

export type TreasuryMovementSource = 'order_payment' | 'retail_sale' | 'record';

export interface TreasuryMovement {
  id: string;
  source: TreasuryMovementSource;
  occurredAt: string;
  concept: string;
  detail?: string;
  account?: TreasuryAccount;
  method?: PaymentMethod;
  /** Importe con signo (ingreso +, egreso −). */
  amount: number;
  fee: number;
  net: number;
  voided: boolean;
  voidedAt?: string;
  voidReason?: string;
  orderId?: string;
  recordId?: string;
}

export interface TreasuryAccountBalance {
  account: TreasuryAccount;
  balance: number;
  fees: number;
}

export type CalendarFeedType = 'delivery' | 'event' | 'reminder';

export interface CalendarEntry {
  id: string;
  kind: CalendarEntryKind;
  title: string;
  notes?: string;
  /** YYYY-MM-DD */
  date: string;
  startTime?: string;
  endTime?: string;
  allDay: boolean;
  repeat: CalendarRepeat;
  /** 1=Lun … 7=Dom */
  weekdays: number[];
  notify: CalendarNotify;
  linkType?: CalendarLinkType;
  linkId?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarFeedItem {
  id: string;
  type: CalendarFeedType;
  date: string;
  title: string;
  subtitle?: string;
  startTime?: string;
  endTime?: string;
  allDay?: boolean;
  completed?: boolean;
  late?: boolean;
  entryId?: string;
  orderId?: string;
  linkType?: CalendarLinkType;
  linkId?: string;
  total?: number;
  customerName?: string;
}

export interface TreasuryDebtorBalance {
  name: string;
  amount: number;
}

export interface TreasuryOverview {
  availableBalance: number;
  totalIncome: number;
  totalExpenses: number;
  totalSalesIncome: number;
  totalManualIncome: number;
  accounts: TreasuryAccountBalance[];
  movements: TreasuryMovement[];
  expenses: TreasuryExpense[];
  recordNameSuggestions: string[];
  recipientNameSuggestions: string[];
  debtors: TreasuryDebtorBalance[];
}

/** Payload de creación/actualización alineado con el DTO HTTP. */
export type CreateProductDto = {
  characteristics?: ProductCharacteristic[];
  variantStock?: VariantStockCell[];
  variantPrices?: VariantPrice[];
  name: string;
  description?: string;
  type: ProductType;
  images?: string[];
  attachments?: ProductAttachment[];
  categoryIds?: string[];
  price?: number;
  cost?: number;
  size?: string;
  published?: boolean;
  includesPieces?: boolean;
  sumPiecesPackaging?: boolean;
  grams?: number;
  printTimeHours?: number;
  workTimeHours?: number;
  brand?: string;
  filamentType?: FilamentType;
  filaments?: FdmFilamentLine[];
  purgeGrams?: number | null;
  colorChanges?: number | null;
  preferredPrinterId?: string | null;
  resinType?: ResinType | string;
  colorId?: string;
  washMinutes?: number;
  cureMinutes?: number;
  pressMinutes?: number;
  paperType?: PaperType;
  impresoId?: string;
  widthCm?: number;
  lengthCm?: number;
  heightCm?: number;
  estampadoPrints?: EstampadoPrintSpec[];
  estampadoPressCycles?: EstampadoPressCycle[];
  estampadoSupplies?: EstampadoSupplyLine[];
  /** Packaging (§27): misma forma que los insumos. */
  packagingSupplies?: EstampadoSupplyLine[];
  prints?: EstampadoPrintSpec[];
  pressCycles?: EstampadoPressCycle[];
  supplies?: EstampadoSupplyLine[];
  assemblyTimeHours?: number;
  /** Precio manual que reemplaza la suma de componentes. */
  suggestedPrice?: number | null;
  /** % de ganancia guardado del proceso (§16.6). */
  processMarginPercent?: number | null;
  discountPercent?: number | null;
  discountAmount?: number | null;
  components?: ProductComponent[];
  stock?: number;
};

export type UpdateProductDto = Partial<CreateProductDto>;

export interface WorkArea {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface RolePermissionEntry {
  action: import('./enums').PermissionAction;
  areaId: string | null;
}

export interface AppRole {
  id: string;
  name: string;
  description?: string;
  isSystem: boolean;
  permissions: RolePermissionEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface UserPermissionOverrideEntry {
  action: import('./enums').PermissionAction;
  areaId: string | null;
  granted: boolean;
}

/** Listado chico para elegir responsable. Sin overrides ni secretos. */
export interface OrderResponsibleOption {
  id: string;
  displayName: string;
  firebaseUid: string;
  active: boolean;
}

export interface AppUser {
  id: string;
  firebaseUid?: string;
  email: string;
  displayName: string;
  active: boolean;
  roleIds: string[];
  permissionOverrides: UserPermissionOverrideEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ResolvedPermissionEntry {
  action: import('./enums').PermissionAction;
  areaId: string | null;
  granted: boolean;
}

export interface CurrentUserProfile extends AppUser {
  roles: AppRole[];
  permissions: ResolvedPermissionEntry[];
  isAdmin: boolean;
}

export interface Fair {
  id: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  recurring: boolean;
  calendarEntryId: string | null;
  status: FairStatus;
  openedAt: string | null;
  openingFloat: number;
  closedAt: string | null;
  countedCash: number | null;
  cashDifference: number | null;
  differenceReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FairSummary extends Fair {
  salesCount: number;
  sold: number;
  cost: number;
  expenses: number;
  result: number;
}

export interface FairBestHour {
  from: string;
  to: string;
  count: number;
}

export interface FairDetail extends FairSummary {
  byMethod: { efectivo: number; mercado_pago: number; transferencia: number };
  /** Gastos pagados con la caja de la feria (se restan del esperado). */
  cashExpenses: number;
  expectedCash: number;
  bestHour: FairBestHour | null;
  expensesList: Array<{
    id: string;
    name: string;
    amount: number;
    account: TreasuryAccount;
    occurredAt: string;
  }>;
  sales: Array<{
    id: string;
    soldAt: string;
    total: number;
    method: PaymentMethod;
    items: Array<{
      productId?: string;
      name: string;
      quantity: number;
      unitPrice: number;
    }>;
  }>;
}

export interface FairsOverview {
  fairs: FairSummary[];
  kpis: {
    sold: number;
    net: number;
    fairsCount: number;
    bestFair: { id: string; name: string; date: string; result: number } | null;
    topProduct: { productId: string; name: string; quantity: number } | null;
  };
}

export interface FairPlanItem {
  productId: string;
  name: string;
  average: number;
  stock: number;
  take: number;
  toPrint: number;
}

export interface FairPlan {
  basedOn: number;
  items: FairPlanItem[];
}

export interface ChatConversation {
  id: string;
  channel: ChatChannel;
  /** Teléfono (WhatsApp) o id del usuario en Instagram/Messenger. */
  externalId: string;
  displayName: string | null;
  displayPhone: string | null;
  customerId: string | null;
  handedOff: boolean;
  /** El agente automático no responde en este chat. */
  agentPaused: boolean;
  lastReadAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  direction: ChatDirection;
  author: ChatAuthor;
  authorUserId: string | null;
  text: string;
  attachments: ProductAttachment[];
  status: ChatMessageStatus;
  externalMessageId: string | null;
  quoteId: string | null;
  sentAt: string;
  updatedAt: string;
}

export interface ChatSummary {
  id: string;
  channel: ChatChannel;
  externalId: string;
  displayName: string | null;
  displayPhone: string | null;
  /** Nombre del cliente vinculado; si no hay, el del canal. */
  contactName: string | null;
  customerId: string | null;
  status: ChatStatus;
  agentPaused: boolean;
  unreadCount: number;
  pendingSuggestions: number;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  lastMessageDirection: ChatDirection | null;
  lastInboundAt: string | null;
  windowOpen: boolean;
  windowExpiresAt: string | null;
}

export interface ChatDetail {
  conversation: ChatSummary;
  messages: ChatMessage[];
  suggestionQuotes: Record<
    string,
    {
      id: string;
      status: QuoteStatus;
      total: number;
      items: Array<{
        productName: string;
        quantity: number;
        unitPrice: number;
      }>;
    }
  >;
  customer: Customer | null;
  customerContext: {
    lastOrder: { id: string; total: number; createdAt: string } | null;
    openQuotes: Array<{ id: string; status: QuoteStatus; total: number }>;
  } | null;
}

/** Vínculo tienda ↔ Odell (§29.6). `id` es el id del producto en la tienda. */
export interface TiendanubeProductLink {
  id: string;
  variantId: string | null;
  /** null = el producto se borró en Odell. */
  productId: string | null;
  imported: boolean;
  /**
   * Fotos subidas desde Odell. La tienda les cambia la URL: sin esto, cada
   * «Actualizar» las volvería a subir.
   */
  images?: TiendanubeUploadedImage[];
  createdAt: string;
}

export interface TiendanubeUploadedImage {
  /** Id de la foto en la tienda. */
  id: number;
  /** URL de la foto en Odell. */
  url: string;
}

/** Categoría de la tienda ya copiada. `id` es el id en la tienda (§29.6). */
export interface TiendanubeCategoryLink {
  id: string;
  /** null = la categoría se borró en Odell. */
  categoryId: string | null;
  createdAt: string;
}
