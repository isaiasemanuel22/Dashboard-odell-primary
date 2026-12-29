import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { ensureBrand, hydrateBrandNames } from '../store/brand-link.util';
import { BrandMaterialType } from '../common/enums';
import { CurrentUserProfile } from '../common/interfaces';
import { AppConfigService } from '../config/app-config.service';
import { StoreChangeService } from '../store/store-change.service';
import { StorePersistenceService } from '../store/store-persistence.service';
import { assertNonNegativeNumber } from '../common/validators/domain.validators';
import {
  ensureMachineProfiles,
  normalizeMachineProfiles,
} from './machine-profile.util';
import {
  addMachineCost as addMachineCostEntry,
  addMachineProfile as addMachineProfileEntry,
  addPowerConsumption as addPowerConsumptionEntry,
  removeMachineCost as removeMachineCostEntry,
  removeMachineProfile as removeMachineProfileEntry,
  removePowerConsumption as removePowerConsumptionEntry,
  updateMachineCost as updateMachineCostEntry,
  updateMachineProfile as updateMachineProfileEntry,
  updatePowerConsumption as updatePowerConsumptionEntry,
} from './machine-equipment.settings';
import {
  mergeProfitMargins,
  normalizeProfitMargins,
} from './profit-margins.util';
import {
  applyIntegrationsPatch,
  IntegrationsPatch,
  normalizeIntegrations,
} from './integrations.util';
import { IntegrationsSettings } from '../common/interfaces';
import { normalizeWholesaleDiscount } from './wholesale-discount.util';
import { normalizeAutomaticAlerts } from './automatic-alerts.util';
import { normalizeAgentTools } from './agent-tools.util';
import { normalizeAttendant } from './attendant-settings.util';
import { appendSupplyPriceHistory } from '../supplies/supply-price-history.util';
import {
  AgentToolsSettings,
  AttendantSettings,
  AutomaticAlertsSettings,
  ColorConfig,
  FilamentPriceConfig,
  FilamentTypeConfig,
  GeneralSettings,
  MachineCostConfig,
  MachineProfile,
  PaperPricesPerSqm,
  PaperReferenceSheets,
  PowerConsumptionConfig,
  ResinPriceConfig,
  ResinTypeConfig,
  ServiceProfitMargins,
  WholesaleDiscountSettings,
} from '../common/interfaces';
import {
  normalizePaperReferenceSheets,
  referenceSheetFromPricePerSqm,
  syncPaperPricesFromReferenceSheets,
} from '../common/paper-cost.util';
import { MachineProfileRole, SupplyCategory } from '../common/enums';
import { validateColorConfig } from '../common/color.util';
import { COLOR_CHARACTERISTIC_ID } from '../products/product-variants.util';
import { StoreService } from '../store/store.service';
import { RealtimeScope } from '../realtime/realtime.types';
import {
  ensureFilamentTypeCatalog,
  findFilamentTypeByName,
  hydrateFilamentPricesWithTypeIds,
  normalizeFilamentTypeName,
  resolveFilamentTypeForPrice,
} from './filament-type-catalog.util';
import {
  ensureResinTypeCatalog,
  findResinTypeByName,
  hydrateResinPricesWithTypeIds,
  normalizeResinTypeName,
  resolveResinTypeForPrice,
} from './resin-type-catalog.util';
import { filamentTypeCodeFromName } from '../store/default-filament-types.seed';
import { resinTypeCodeFromName } from '../store/default-resin-types.seed';

@Injectable()
export class SettingsService {
  constructor(
    private readonly store: StoreService,
    private readonly persistence: StorePersistenceService,
    private readonly storeChange: StoreChangeService,
    private readonly config: AppConfigService,
  ) {}

  getGeneralSettings(): GeneralSettings {
    hydrateBrandNames(this.store);
    this.store.generalSettings.machineProfiles = ensureMachineProfiles(
      this.store.generalSettings,
    );
    this.store.generalSettings.profitMargins = normalizeProfitMargins(
      this.store.generalSettings.profitMargins,
    );
    this.store.generalSettings.wholesaleDiscount = normalizeWholesaleDiscount(
      this.store.generalSettings.wholesaleDiscount,
    );
    this.store.generalSettings.integrations = normalizeIntegrations(
      this.store.generalSettings.integrations,
    );
    this.store.generalSettings.automaticAlerts = normalizeAutomaticAlerts(
      this.store.generalSettings.automaticAlerts,
    );
    this.store.generalSettings.agentTools = normalizeAgentTools(
      this.store.generalSettings.agentTools,
    );
    this.store.generalSettings.attendant = normalizeAttendant(
      this.store.generalSettings.attendant,
    );
    this.store.generalSettings.paperReferenceSheets =
      normalizePaperReferenceSheets(
        this.store.generalSettings.paperReferenceSheets,
        this.store.generalSettings.paperPricesPerSqm,
      );
    this.store.generalSettings.paperPricesPerSqm =
      syncPaperPricesFromReferenceSheets(
        this.store.generalSettings.paperReferenceSheets,
      );
    hydrateFilamentPricesWithTypeIds(this.store.generalSettings, {
      seedIfEmpty: false,
    });
    hydrateResinPricesWithTypeIds(this.store.generalSettings, {
      seedIfEmpty: false,
    });
    return structuredClone(this.store.generalSettings);
  }

  updateGeneralSettings(data: Partial<GeneralSettings>): GeneralSettings {
    if (data.filamentTypeAverages) {
      for (const [key, value] of Object.entries(data.filamentTypeAverages)) {
        if (value == null) continue;
        assertNonNegativeNumber(value, `filamentTypeAverages.${key}`);
      }
    }
    if (data.resinTypeAverages) {
      for (const [key, value] of Object.entries(data.resinTypeAverages)) {
        if (value == null) continue;
        assertNonNegativeNumber(value, `resinTypeAverages.${key}`);
      }
    }

    this.store.generalSettings = {
      ...this.store.generalSettings,
      filamentTypeAverages: {
        ...this.store.generalSettings.filamentTypeAverages,
        ...(data.filamentTypeAverages ?? {}),
      },
      resinTypeAverages: {
        ...this.store.generalSettings.resinTypeAverages,
        ...(data.resinTypeAverages ?? {}),
      },
    };
    this.recordSettingsChange(['settings']);
    return structuredClone(this.store.generalSettings);
  }

  /**
   * Router legacy para PATCH /settings/general.
   * Evita `{ ...store, ...dto }` que pisaba campos con `undefined` cuando el body era parcial.
   */
  patchGeneralSettings(data: {
    electricityCostPerKwh?: number;
    laborCostPerHour?: number;
    modelingRatePerHour?: number;
    graphicDesignRatePerHour?: number;
    errorMarginPercent?: number;
    profitMargins?: Partial<ServiceProfitMargins>;
    paperPricesPerSqm?: Partial<PaperPricesPerSqm>;
    paperReferenceSheets?: Partial<PaperReferenceSheets>;
    machineProfiles?: unknown[];
    filamentTypeAverages?: Partial<GeneralSettings['filamentTypeAverages']>;
    resinTypeAverages?: Partial<GeneralSettings['resinTypeAverages']>;
  }): GeneralSettings {
    // Se valida lo que se puede antes de tocar nada, y si algo falla igual
    // a mitad de camino se restaura el estado anterior (todo o nada).
    const validatedProfiles =
      data.machineProfiles !== undefined
        ? this.validateMachineProfilesInput(data.machineProfiles)
        : undefined;
    const backup = structuredClone(this.store.generalSettings);
    try {
      this.applyGeneralPatch(data, validatedProfiles);
    } catch (error) {
      const current = this.store.generalSettings as unknown as Record<
        string,
        unknown
      >;
      for (const key of Object.keys(current)) delete current[key];
      Object.assign(current, backup);
      throw error;
    }
    return this.getGeneralSettings();
  }

  private validateMachineProfilesInput(input: unknown): MachineProfile[] {
    if (!Array.isArray(input) || input.length > 50) {
      throw new BadRequestException(
        'Los perfiles de máquina tienen que ser una lista de hasta 50',
      );
    }
    const roles = Object.values(MachineProfileRole) as string[];
    for (const entry of input) {
      const profile = entry as Record<string, unknown> | null;
      if (
        !profile ||
        typeof profile !== 'object' ||
        typeof profile.name !== 'string' ||
        !profile.name.trim() ||
        profile.name.length > 255 ||
        typeof profile.role !== 'string' ||
        !roles.includes(profile.role)
      ) {
        throw new BadRequestException(
          'Cada perfil de máquina necesita un nombre y un rol válido',
        );
      }
      for (const field of ['watts', 'costPerHour', 'consumptionMl']) {
        const value = profile[field];
        if (
          value !== undefined &&
          value !== null &&
          (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
        ) {
          throw new BadRequestException(
            `El perfil de máquina «${profile.name}» tiene un valor inválido en ${field}`,
          );
        }
      }
    }
    return input as MachineProfile[];
  }

  private applyGeneralPatch(
    data: Parameters<SettingsService['patchGeneralSettings']>[0],
    validatedProfiles: MachineProfile[] | undefined,
  ): void {
    if (
      data.electricityCostPerKwh !== undefined ||
      data.laborCostPerHour !== undefined ||
      data.modelingRatePerHour !== undefined ||
      data.graphicDesignRatePerHour !== undefined ||
      data.errorMarginPercent !== undefined
    ) {
      this.updateCoreValues({
        electricityCostPerKwh: data.electricityCostPerKwh,
        laborCostPerHour: data.laborCostPerHour,
        modelingRatePerHour: data.modelingRatePerHour,
        graphicDesignRatePerHour: data.graphicDesignRatePerHour,
        errorMarginPercent: data.errorMarginPercent,
      });
    }

    if (data.profitMargins !== undefined) {
      this.updateProfitMargins(data.profitMargins);
    }

    if (data.paperReferenceSheets !== undefined) {
      this.updatePaperPrices(data.paperReferenceSheets);
    } else if (data.paperPricesPerSqm !== undefined) {
      const sheets = this.store.generalSettings.paperReferenceSheets;
      const partial: Partial<PaperReferenceSheets> = {};
      if (data.paperPricesPerSqm.sublimacion != null) {
        partial.sublimacion = referenceSheetFromPricePerSqm(
          data.paperPricesPerSqm.sublimacion,
          sheets.sublimacion.widthCm,
          sheets.sublimacion.lengthCm,
        );
      }
      if (data.paperPricesPerSqm.dtf != null) {
        partial.dtf = referenceSheetFromPricePerSqm(
          data.paperPricesPerSqm.dtf,
          sheets.dtf.widthCm,
          sheets.dtf.lengthCm,
        );
      }
      if (data.paperPricesPerSqm.dtfUv != null) {
        partial.dtfUv = referenceSheetFromPricePerSqm(
          data.paperPricesPerSqm.dtfUv,
          sheets.dtfUv.widthCm,
          sheets.dtfUv.lengthCm,
        );
      }
      this.updatePaperPrices(partial);
    }

    if (validatedProfiles !== undefined) {
      this.replaceMachineProfiles(validatedProfiles);
    }

    if (
      data.filamentTypeAverages !== undefined ||
      data.resinTypeAverages !== undefined
    ) {
      this.updateGeneralSettings({
        filamentTypeAverages: data.filamentTypeAverages,
        resinTypeAverages: data.resinTypeAverages,
      });
    }
  }

  private replaceMachineProfiles(profiles: MachineProfile[]): void {
    this.store.generalSettings.machineProfiles = ensureMachineProfiles({
      ...this.store.generalSettings,
      machineProfiles: normalizeMachineProfiles(profiles),
    });
    this.recordSettingsChange(['settings', 'products']);
  }

  updateCoreValues(data: {
    electricityCostPerKwh?: number;
    laborCostPerHour?: number;
    modelingRatePerHour?: number;
    graphicDesignRatePerHour?: number;
    errorMarginPercent?: number;
  }): Pick<
    GeneralSettings,
    | 'electricityCostPerKwh'
    | 'laborCostPerHour'
    | 'modelingRatePerHour'
    | 'graphicDesignRatePerHour'
    | 'errorMarginPercent'
  > {
    if (data.electricityCostPerKwh !== undefined) {
      assertNonNegativeNumber(
        data.electricityCostPerKwh,
        'electricityCostPerKwh',
      );
    }
    if (data.laborCostPerHour !== undefined) {
      assertNonNegativeNumber(data.laborCostPerHour, 'laborCostPerHour');
    }
    if (data.modelingRatePerHour !== undefined) {
      assertNonNegativeNumber(data.modelingRatePerHour, 'modelingRatePerHour');
    }
    if (data.graphicDesignRatePerHour !== undefined) {
      assertNonNegativeNumber(
        data.graphicDesignRatePerHour,
        'graphicDesignRatePerHour',
      );
    }
    if (data.errorMarginPercent !== undefined) {
      const margin = Number(data.errorMarginPercent);
      if (!Number.isFinite(margin) || margin < 0 || margin > 100) {
        throw new BadRequestException(
          'El margen de error debe estar entre 0 y 100',
        );
      }
    }

    if (data.electricityCostPerKwh !== undefined) {
      this.store.generalSettings.electricityCostPerKwh =
        data.electricityCostPerKwh;
    }
    if (data.laborCostPerHour !== undefined) {
      this.store.generalSettings.laborCostPerHour = data.laborCostPerHour;
    }
    if (data.modelingRatePerHour !== undefined) {
      this.store.generalSettings.modelingRatePerHour = data.modelingRatePerHour;
    }
    if (data.graphicDesignRatePerHour !== undefined) {
      this.store.generalSettings.graphicDesignRatePerHour =
        data.graphicDesignRatePerHour;
    }
    if (data.errorMarginPercent !== undefined) {
      this.store.generalSettings.errorMarginPercent = data.errorMarginPercent;
    }

    this.recordSettingsChange(['settings', 'products']);
    return {
      electricityCostPerKwh: this.store.generalSettings.electricityCostPerKwh,
      laborCostPerHour: this.store.generalSettings.laborCostPerHour,
      modelingRatePerHour: this.store.generalSettings.modelingRatePerHour,
      graphicDesignRatePerHour:
        this.store.generalSettings.graphicDesignRatePerHour,
      errorMarginPercent: this.store.generalSettings.errorMarginPercent,
    };
  }

  updateProfitMargins(
    profitMargins: Partial<ServiceProfitMargins>,
  ): ServiceProfitMargins {
    for (const [key, value] of Object.entries(profitMargins)) {
      const margin = Number(value);
      if (!Number.isFinite(margin) || margin < 0 || margin > 999) {
        throw new BadRequestException(
          `Margen inválido para ${key}: debe estar entre 0 y 999`,
        );
      }
    }

    this.store.generalSettings.profitMargins = mergeProfitMargins(
      this.store.generalSettings.profitMargins,
      profitMargins,
    );
    this.recordSettingsChange(['settings', 'products']);
    return structuredClone(this.store.generalSettings.profitMargins);
  }

  updateWholesaleDiscount(
    data: Partial<WholesaleDiscountSettings>,
  ): WholesaleDiscountSettings {
    if (data.percent !== undefined) {
      const percent = Number(data.percent);
      if (!Number.isFinite(percent) || percent < 0 || percent > 99) {
        throw new BadRequestException(
          'El descuento por mayor debe estar entre 0 y 99',
        );
      }
    }

    // Solo pisa las claves enviadas: una clave ausente no vuelve al default.
    const patch = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
    this.store.generalSettings.wholesaleDiscount = normalizeWholesaleDiscount({
      ...normalizeWholesaleDiscount(
        this.store.generalSettings.wholesaleDiscount,
      ),
      ...patch,
    });
    this.recordSettingsChange(['settings', 'products']);
    return structuredClone(this.store.generalSettings.wholesaleDiscount);
  }

  updateIntegrations(patch: IntegrationsPatch): IntegrationsSettings {
    this.store.generalSettings.integrations = applyIntegrationsPatch(
      this.store.generalSettings.integrations,
      patch,
    );
    this.recordSettingsChange(['settings']);
    return structuredClone(this.store.generalSettings.integrations);
  }

  getAutomaticAlerts(): AutomaticAlertsSettings {
    return normalizeAutomaticAlerts(this.store.generalSettings.automaticAlerts);
  }

  updateAutomaticAlerts(
    data: Partial<AutomaticAlertsSettings>,
  ): AutomaticAlertsSettings {
    // Solo pisa las claves enviadas: una clave ausente no vuelve al default.
    const patch = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
    this.store.generalSettings.automaticAlerts = normalizeAutomaticAlerts({
      ...this.getAutomaticAlerts(),
      ...patch,
    });
    this.recordSettingsChange(['settings']);
    return this.getAutomaticAlerts();
  }

  getAgentTools(): AgentToolsSettings {
    return normalizeAgentTools(this.store.generalSettings.agentTools);
  }

  updateAgentTools(data: Partial<AgentToolsSettings>): AgentToolsSettings {
    // Solo pisa las claves enviadas: una clave ausente no vuelve al default.
    const patch = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
    this.store.generalSettings.agentTools = normalizeAgentTools({
      ...this.getAgentTools(),
      ...patch,
    });
    this.recordSettingsChange(['settings']);
    return this.getAgentTools();
  }

  getAttendant(): AttendantSettings {
    return normalizeAttendant(this.store.generalSettings.attendant);
  }

  updateAttendant(data: Partial<AttendantSettings>): AttendantSettings {
    // Solo pisa las claves enviadas: una clave ausente no vuelve al default.
    const patch = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
    this.store.generalSettings.attendant = normalizeAttendant({
      ...this.getAttendant(),
      ...patch,
    });
    this.recordSettingsChange(['settings']);
    return this.getAttendant();
  }

  updatePaperPrices(
    paperReferenceSheets: Partial<PaperReferenceSheets>,
  ): PaperReferenceSheets {
    for (const [key, sheet] of Object.entries(paperReferenceSheets)) {
      if (!sheet) continue;
      assertNonNegativeNumber(
        sheet.widthCm,
        `paperReferenceSheets.${key}.widthCm`,
      );
      assertNonNegativeNumber(
        sheet.lengthCm,
        `paperReferenceSheets.${key}.lengthCm`,
      );
      assertNonNegativeNumber(sheet.price, `paperReferenceSheets.${key}.price`);
    }

    this.store.generalSettings.paperReferenceSheets =
      normalizePaperReferenceSheets(
        {
          ...this.store.generalSettings.paperReferenceSheets,
          ...paperReferenceSheets,
        },
        this.store.generalSettings.paperPricesPerSqm,
      );
    this.store.generalSettings.paperPricesPerSqm =
      syncPaperPricesFromReferenceSheets(
        this.store.generalSettings.paperReferenceSheets,
      );
    this.recordSettingsChange(['settings']);
    return structuredClone(this.store.generalSettings.paperReferenceSheets);
  }

  getMachineProfiles(): MachineProfile[] {
    return structuredClone(ensureMachineProfiles(this.store.generalSettings));
  }

  addMachineProfile(data: Omit<MachineProfile, 'id'>): MachineProfile {
    return addMachineProfileEntry(
      this.store.generalSettings,
      data,
      (prefix, list) => this.store.nextId(prefix, list),
      () => this.recordSettingsChange(['settings', 'products']),
    );
  }

  updateMachineProfile(
    id: string,
    data: Partial<Omit<MachineProfile, 'id'>>,
  ): MachineProfile {
    return updateMachineProfileEntry(this.store.generalSettings, id, data, () =>
      this.recordSettingsChange(['settings', 'products']),
    );
  }

  removeMachineProfile(id: string): void {
    removeMachineProfileEntry(this.store.generalSettings, id, () =>
      this.recordSettingsChange(['settings', 'products']),
    );
  }

  addPowerConsumption(
    data: Omit<PowerConsumptionConfig, 'id'>,
  ): PowerConsumptionConfig {
    return addPowerConsumptionEntry(
      this.store.generalSettings,
      data,
      (prefix, list) => this.store.nextId(prefix, list),
      () => this.recordSettingsChange(['settings', 'products']),
    );
  }

  updatePowerConsumption(
    id: string,
    data: Partial<Omit<PowerConsumptionConfig, 'id'>>,
  ): PowerConsumptionConfig {
    return updatePowerConsumptionEntry(
      this.store.generalSettings,
      id,
      data,
      () => this.recordSettingsChange(['settings', 'products']),
    );
  }

  removePowerConsumption(id: string): void {
    removePowerConsumptionEntry(this.store.generalSettings, id, () =>
      this.recordSettingsChange(['settings', 'products']),
    );
  }

  addMachineCost(data: Omit<MachineCostConfig, 'id'>): MachineCostConfig {
    return addMachineCostEntry(
      this.store.generalSettings,
      data,
      (prefix, list) => this.store.nextId(prefix, list),
      () => this.recordSettingsChange(['settings', 'products']),
    );
  }

  updateMachineCost(
    id: string,
    data: Partial<Omit<MachineCostConfig, 'id'>>,
  ): MachineCostConfig {
    return updateMachineCostEntry(this.store.generalSettings, id, data, () =>
      this.recordSettingsChange(['settings', 'products']),
    );
  }

  removeMachineCost(id: string): void {
    removeMachineCostEntry(this.store.generalSettings, id, () =>
      this.recordSettingsChange(['settings', 'products']),
    );
  }

  addFilamentPrice(
    data: Omit<FilamentPriceConfig, 'id'> & {
      filamentTypeId?: string;
      materialType?: string;
    },
  ): FilamentPriceConfig {
    const brand = ensureBrand(
      this.store,
      data.brand ?? '',
      BrandMaterialType.FILAMENT,
    );
    const typed = resolveFilamentTypeForPrice(this.store.generalSettings, {
      filamentTypeId: data.filamentTypeId,
      materialType: data.materialType,
    });
    const entry: FilamentPriceConfig = {
      id: this.store.nextId('fp', this.store.generalSettings.filamentPrices),
      brandId: brand.id,
      brand: brand.name,
      filamentTypeId: typed.filamentTypeId,
      materialType: typed.materialType,
      pricePerKg: data.pricePerKg,
    };
    this.store.generalSettings.filamentPrices.push(entry);
    this.syncFilamentSupplies(entry);
    this.recordSettingsChange(['settings', 'supplies', 'products']);
    return entry;
  }

  updateFilamentPrice(
    id: string,
    data: Partial<Omit<FilamentPriceConfig, 'id'>> & {
      filamentTypeId?: string;
      materialType?: string;
    },
  ): FilamentPriceConfig {
    const index = this.store.generalSettings.filamentPrices.findIndex(
      (p) => p.id === id,
    );
    if (index === -1) {
      throw new NotFoundException('Precio de filamento no encontrado');
    }
    const current = this.store.generalSettings.filamentPrices[index];
    const brand = data.brand
      ? ensureBrand(this.store, data.brand, BrandMaterialType.FILAMENT)
      : undefined;
    const typed =
      data.filamentTypeId !== undefined || data.materialType !== undefined
        ? resolveFilamentTypeForPrice(this.store.generalSettings, {
            filamentTypeId: data.filamentTypeId,
            materialType: data.materialType,
          })
        : {
            filamentTypeId: current.filamentTypeId ?? '',
            materialType: String(current.materialType),
          };
    this.store.generalSettings.filamentPrices[index] = {
      ...current,
      filamentTypeId: typed.filamentTypeId || current.filamentTypeId,
      materialType: typed.materialType || current.materialType,
      pricePerKg: data.pricePerKg ?? current.pricePerKg,
      brandId: brand?.id ?? current.brandId,
      brand: brand?.name ?? current.brand,
    };
    const updated = this.store.generalSettings.filamentPrices[index];
    this.syncFilamentSupplies(updated);
    this.recordSettingsChange(['settings', 'supplies', 'products']);
    return updated;
  }

  removeFilamentPrice(id: string): void {
    this.store.generalSettings.filamentPrices =
      this.store.generalSettings.filamentPrices.filter((p) => p.id !== id);
    this.recordSettingsChange(['settings', 'products']);
  }

  addResinPrice(
    data: Omit<ResinPriceConfig, 'id'> & {
      resinTypeId?: string;
      resinType?: string;
    },
  ): ResinPriceConfig {
    const brand = ensureBrand(
      this.store,
      data.brand ?? '',
      BrandMaterialType.RESIN,
    );
    const typed = resolveResinTypeForPrice(this.store.generalSettings, {
      resinTypeId: data.resinTypeId,
      resinType: data.resinType,
    });
    const entry: ResinPriceConfig = {
      id: this.store.nextId('rp', this.store.generalSettings.resinPrices),
      brandId: brand.id,
      brand: brand.name,
      resinTypeId: typed.resinTypeId,
      resinType: typed.resinType,
      pricePerLiter: data.pricePerLiter,
    };
    this.store.generalSettings.resinPrices.push(entry);
    this.syncResinSupplies(entry);
    this.recordSettingsChange(['settings', 'supplies', 'products']);
    return entry;
  }

  updateResinPrice(
    id: string,
    data: Partial<Omit<ResinPriceConfig, 'id'>> & {
      resinTypeId?: string;
      resinType?: string;
    },
  ): ResinPriceConfig {
    const index = this.store.generalSettings.resinPrices.findIndex(
      (p) => p.id === id,
    );
    if (index === -1) {
      throw new NotFoundException('Precio de resina no encontrado');
    }
    const current = this.store.generalSettings.resinPrices[index];
    const brand = data.brand
      ? ensureBrand(this.store, data.brand, BrandMaterialType.RESIN)
      : undefined;
    const typed =
      data.resinTypeId !== undefined || data.resinType !== undefined
        ? resolveResinTypeForPrice(this.store.generalSettings, {
            resinTypeId: data.resinTypeId,
            resinType: data.resinType,
          })
        : {
            resinTypeId: current.resinTypeId ?? '',
            resinType: String(current.resinType),
          };
    this.store.generalSettings.resinPrices[index] = {
      ...current,
      resinTypeId: typed.resinTypeId || current.resinTypeId,
      resinType: typed.resinType || current.resinType,
      pricePerLiter: data.pricePerLiter ?? current.pricePerLiter,
      brandId: brand?.id ?? current.brandId,
      brand: brand?.name ?? current.brand,
    };
    const updated = this.store.generalSettings.resinPrices[index];
    this.syncResinSupplies(updated);
    this.recordSettingsChange(['settings', 'supplies', 'products']);
    return updated;
  }

  removeResinPrice(id: string): void {
    this.store.generalSettings.resinPrices =
      this.store.generalSettings.resinPrices.filter((p) => p.id !== id);
    this.recordSettingsChange(['settings', 'products']);
  }

  addResinType(data: Omit<ResinTypeConfig, 'id'>): ResinTypeConfig {
    const name = normalizeResinTypeName(data.name ?? '');
    if (!name) {
      throw new BadRequestException('El nombre del tipo es obligatorio');
    }
    const catalog = ensureResinTypeCatalog(this.store.generalSettings);
    const existing = findResinTypeByName(catalog, name);
    if (existing) {
      return existing;
    }
    const entry: ResinTypeConfig = {
      id: this.store.nextId('rt', catalog),
      name,
    };
    catalog.push(entry);
    this.recordSettingsChange(['settings']);
    return entry;
  }

  updateResinType(
    id: string,
    data: Partial<Omit<ResinTypeConfig, 'id'>>,
  ): ResinTypeConfig {
    const catalog = ensureResinTypeCatalog(this.store.generalSettings);
    const index = catalog.findIndex((entry) => entry.id === id);
    if (index === -1) {
      throw new NotFoundException('Tipo de resina no encontrado');
    }
    const name = normalizeResinTypeName(data.name ?? catalog[index].name);
    if (!name) {
      throw new BadRequestException('El nombre del tipo es obligatorio');
    }
    const duplicate = findResinTypeByName(catalog, name);
    if (duplicate && duplicate.id !== id) {
      throw new BadRequestException('Ya existe un tipo con ese nombre');
    }
    const previousCode = resinTypeCodeFromName(catalog[index].name);
    if (
      previousCode !== resinTypeCodeFromName(name) &&
      this.isTypeCodeInUse('resinType', previousCode)
    ) {
      throw new BadRequestException(
        'No se puede renombrar: el tipo de resina está en uso en productos, insumos, bobinas o ítems. Creá un tipo nuevo en su lugar.',
      );
    }
    catalog[index] = { ...catalog[index], name };
    for (const price of this.store.generalSettings.resinPrices) {
      if (price.resinTypeId === id) {
        price.resinType = resinTypeCodeFromName(name);
      }
    }
    this.recordSettingsChange(['settings', 'supplies', 'products']);
    return catalog[index];
  }

  removeResinType(id: string): void {
    const inUse = this.store.generalSettings.resinPrices.some(
      (price) => price.resinTypeId === id,
    );
    if (inUse) {
      throw new BadRequestException(
        'No se puede eliminar: el tipo está asignado a uno o más precios de resina',
      );
    }
    this.store.generalSettings.resinTypes = (
      this.store.generalSettings.resinTypes ?? []
    ).filter((entry) => entry.id !== id);
    this.recordSettingsChange(['settings']);
  }

  addFilamentType(data: Omit<FilamentTypeConfig, 'id'>): FilamentTypeConfig {
    const name = normalizeFilamentTypeName(data.name ?? '');
    if (!name) {
      throw new BadRequestException('El nombre del tipo es obligatorio');
    }
    const catalog = ensureFilamentTypeCatalog(this.store.generalSettings);
    const existing = findFilamentTypeByName(catalog, name);
    if (existing) {
      return existing;
    }
    const entry: FilamentTypeConfig = {
      id: this.store.nextId('ft', catalog),
      name,
    };
    catalog.push(entry);
    this.recordSettingsChange(['settings']);
    return entry;
  }

  updateFilamentType(
    id: string,
    data: Partial<Omit<FilamentTypeConfig, 'id'>>,
  ): FilamentTypeConfig {
    const catalog = ensureFilamentTypeCatalog(this.store.generalSettings);
    const index = catalog.findIndex((entry) => entry.id === id);
    if (index === -1) {
      throw new NotFoundException('Tipo de filamento no encontrado');
    }
    const name = normalizeFilamentTypeName(data.name ?? catalog[index].name);
    if (!name) {
      throw new BadRequestException('El nombre del tipo es obligatorio');
    }
    const duplicate = findFilamentTypeByName(catalog, name);
    if (duplicate && duplicate.id !== id) {
      throw new BadRequestException('Ya existe un tipo con ese nombre');
    }
    const previousCode = filamentTypeCodeFromName(catalog[index].name);
    if (
      previousCode !== filamentTypeCodeFromName(name) &&
      this.isTypeCodeInUse('filamentType', previousCode)
    ) {
      throw new BadRequestException(
        'No se puede renombrar: el tipo de filamento está en uso en productos, insumos, bobinas o ítems. Creá un tipo nuevo en su lugar.',
      );
    }
    catalog[index] = { ...catalog[index], name };
    for (const price of this.store.generalSettings.filamentPrices) {
      if (price.filamentTypeId === id) {
        price.materialType = filamentTypeCodeFromName(name);
      }
    }
    this.recordSettingsChange(['settings', 'supplies', 'products']);
    return catalog[index];
  }

  /** ¿Algún producto, insumo, bobina, pedido o presupuesto usa este código de tipo? */
  private isTypeCodeInUse(
    key: 'filamentType' | 'resinType',
    code: string,
  ): boolean {
    const wanted = code.trim().toLowerCase();
    const scan = (value: unknown, depth: number): boolean => {
      if (depth > 6 || value === null || typeof value !== 'object') {
        return false;
      }
      if (Array.isArray(value)) {
        return value.some((entry) => scan(entry, depth + 1));
      }
      for (const [field, entry] of Object.entries(value)) {
        if (
          field === key &&
          typeof entry === 'string' &&
          entry.trim().toLowerCase() === wanted
        ) {
          return true;
        }
        if (scan(entry, depth + 1)) return true;
      }
      return false;
    };
    return [
      this.store.products,
      this.store.supplies,
      this.store.spools,
      this.store.orders,
      this.store.quotes,
    ].some((collection) => scan(collection, 0));
  }

  removeFilamentType(id: string): void {
    const inUse = this.store.generalSettings.filamentPrices.some(
      (price) => price.filamentTypeId === id,
    );
    if (inUse) {
      throw new BadRequestException(
        'No se puede eliminar: el tipo está asignado a uno o más precios de filamento',
      );
    }
    this.store.generalSettings.filamentTypes = (
      this.store.generalSettings.filamentTypes ?? []
    ).filter((entry) => entry.id !== id);
    this.recordSettingsChange(['settings']);
  }

  addColor(data: Omit<ColorConfig, 'id'>): ColorConfig {
    const validated = validateColorConfig(data);
    const entry: ColorConfig = {
      id: this.store.nextId('clr', this.store.generalSettings.colors ?? []),
      ...validated,
    };
    if (!this.store.generalSettings.colors) {
      this.store.generalSettings.colors = [];
    }
    this.store.generalSettings.colors.push(entry);
    this.recordSettingsChange(['settings']);
    return entry;
  }

  updateColor(id: string, data: Partial<Omit<ColorConfig, 'id'>>): ColorConfig {
    const colors = this.store.generalSettings.colors ?? [];
    const index = colors.findIndex((color) => color.id === id);
    if (index === -1) {
      throw new NotFoundException('Color no encontrado');
    }
    const current = colors[index];
    const validated = validateColorConfig({
      name: data.name ?? current.name,
      hex: data.hex ?? current.hex,
    });
    colors[index] = { ...current, ...validated };
    this.recordSettingsChange(['settings']);
    return colors[index];
  }

  removeColor(id: string): void {
    const inUse = this.store.supplies.some((supply) => supply.colorId === id);
    if (inUse) {
      throw new BadRequestException(
        'No se puede eliminar: el color está asignado a uno o más insumos',
      );
    }
    const inProducts = (this.store.products ?? []).some((product) =>
      product.characteristics?.some(
        (item) =>
          item.characteristicId === COLOR_CHARACTERISTIC_ID &&
          item.optionIds.includes(id),
      ),
    );
    if (inProducts) {
      throw new BadRequestException(
        'No se puede eliminar: el color se usa en uno o más productos',
      );
    }
    this.store.generalSettings.colors = (
      this.store.generalSettings.colors ?? []
    ).filter((color) => color.id !== id);
    this.recordSettingsChange(['settings']);
  }

  private syncFilamentSupplies(filamentPrice: FilamentPriceConfig): void {
    const now = new Date().toISOString();
    for (const supply of this.store.supplies) {
      if (
        supply.category === SupplyCategory.FDM &&
        supply.priceFromSettings &&
        (supply.brandId && filamentPrice.brandId
          ? supply.brandId === filamentPrice.brandId
          : supply.brand?.toLowerCase() ===
            filamentPrice.brand?.toLowerCase()) &&
        (supply.filamentType as string | undefined) ===
          filamentPrice.materialType
      ) {
        const nextPrice = filamentPrice.pricePerKg;
        if (Math.round(Number(supply.unitPrice)) !== Math.round(nextPrice)) {
          supply.priceHistory = appendSupplyPriceHistory(
            supply.priceHistory,
            nextPrice,
            now,
          );
        }
        supply.unitPrice = nextPrice;
        supply.updatedAt = now;
      }
    }
  }

  private syncResinSupplies(resinPrice: ResinPriceConfig): void {
    const now = new Date().toISOString();
    for (const supply of this.store.supplies) {
      if (
        supply.category === SupplyCategory.RESINA &&
        supply.resinType &&
        supply.priceFromSettings &&
        (supply.brandId && resinPrice.brandId
          ? supply.brandId === resinPrice.brandId
          : supply.brand?.toLowerCase() === resinPrice.brand?.toLowerCase()) &&
        supply.resinType === resinPrice.resinType
      ) {
        const nextPrice = resinPrice.pricePerLiter;
        if (Math.round(Number(supply.unitPrice)) !== Math.round(nextPrice)) {
          supply.priceHistory = appendSupplyPriceHistory(
            supply.priceHistory,
            nextPrice,
            now,
          );
        }
        supply.unitPrice = nextPrice;
        supply.updatedAt = now;
      }
    }
  }

  async resetDatabase(
    code: string,
    actor?: CurrentUserProfile | null,
  ): Promise<{ reset: true }> {
    if (this.config.isProduction) {
      throw new NotFoundException('Recurso no disponible');
    }
    if (!actor?.isAdmin) {
      throw new ForbiddenException(
        'Solo un administrador puede resetear la base',
      );
    }

    const expected = this.config.databaseResetCode;
    if (!expected) {
      throw new ForbiddenException('El reseteo de la base está deshabilitado');
    }

    if (!this.resetCodesMatch(code, expected)) {
      throw new BadRequestException('Código de confirmación incorrecto');
    }

    await this.persistence.clearDatabase();
    this.storeChange.notifyAll('update');
    return { reset: true };
  }

  private resetCodesMatch(provided: string, expected: string): boolean {
    const providedBuf = Buffer.from(provided, 'utf8');
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }
    return timingSafeEqual(providedBuf, expectedBuf);
  }

  private recordSettingsChange(
    persistCollections: Array<
      'settings' | 'products' | 'supplies' | 'orders' | 'brands'
    > = ['settings'],
  ): void {
    this.storeChange.recordChange({
      collections: persistCollections,
      realtime: {
        scopes: [...new Set(persistCollections)] as RealtimeScope[],
        action: 'update',
        entity: 'settings',
      },
    });
  }
}
