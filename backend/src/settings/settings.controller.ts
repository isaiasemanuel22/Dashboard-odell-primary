import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AdminOnly } from '../auth/admin-only.decorator';
import { assertAdmin } from '../auth/admin.util';
import { AppConfigService } from '../config/app-config.service';
import {
  ColorConfigDto,
  UpdateColorConfigDto,
  UpdateIntegrationsDto,
  FilamentPriceDto,
  UpdateFilamentPriceDto,
  FilamentTypeConfigDto,
  UpdateFilamentTypeConfigDto,
  MachineCostEntryDto,
  UpdateMachineCostEntryDto,
  MachineProfileDto,
  PowerConsumptionEntryDto,
  UpdatePowerConsumptionEntryDto,
  ResetDatabaseDto,
  ResinPriceDto,
  UpdateResinPriceDto,
  ResinTypeConfigDto,
  UpdateResinTypeConfigDto,
  SupplyDefaultPriceDto,
  UpdateCoreValuesDto,
  LegacyPatchGeneralSettingsDto,
  UpdateMachineProfileDto,
  UpdatePaperPricesDto,
  UpdateProfitMarginsDto,
  UpdateWholesaleDiscountDto,
  UpdateAutomaticAlertsDto,
  UpdateAgentToolsDto,
} from '../common/dto';
import { CostCalculatorService } from './cost-calculator.service';
import { SettingsService } from './settings.service';

@AdminOnly()
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    private readonly costCalculator: CostCalculatorService,
    private readonly config: AppConfigService,
  ) {}

  @Get('general')
  getGeneral() {
    return this.settingsService.getGeneralSettings();
  }

  @Patch('general')
  updateGeneral(@Body() data: LegacyPatchGeneralSettingsDto) {
    return this.settingsService.patchGeneralSettings(data);
  }

  @Patch('integrations')
  updateIntegrations(@Body() data: UpdateIntegrationsDto) {
    return this.settingsService.updateIntegrations(data);
  }

  @Patch('core-values')
  updateCoreValues(@Body() data: UpdateCoreValuesDto) {
    return this.settingsService.updateCoreValues(data);
  }

  @Patch('profit-margins')
  updateProfitMargins(@Body() data: UpdateProfitMarginsDto) {
    return this.settingsService.updateProfitMargins(data.profitMargins);
  }

  @Patch('wholesale-discount')
  updateWholesaleDiscount(@Body() data: UpdateWholesaleDiscountDto) {
    return this.settingsService.updateWholesaleDiscount(data);
  }

  @Patch('automatic-alerts')
  updateAutomaticAlerts(
    @Req() request: Request,
    @Body() data: UpdateAutomaticAlertsDto,
  ) {
    assertAdmin(request, this.config.requireAuth);
    return this.settingsService.updateAutomaticAlerts(data);
  }

  @Patch('agent-tools')
  updateAgentTools(@Req() request: Request, @Body() data: UpdateAgentToolsDto) {
    assertAdmin(request, this.config.requireAuth);
    return this.settingsService.updateAgentTools(data);
  }

  @Patch('paper-prices')
  updatePaperPrices(@Body() data: UpdatePaperPricesDto) {
    return this.settingsService.updatePaperPrices(data.paperReferenceSheets);
  }

  @Get('machine-profiles')
  getMachineProfiles() {
    return this.settingsService.getMachineProfiles();
  }

  @Post('machine-profiles')
  addMachineProfile(@Body() data: MachineProfileDto) {
    return this.settingsService.addMachineProfile(data as never);
  }

  @Patch('machine-profiles/:id')
  updateMachineProfile(
    @Param('id') id: string,
    @Body() data: UpdateMachineProfileDto,
  ) {
    return this.settingsService.updateMachineProfile(id, data as never);
  }

  @Delete('machine-profiles/:id')
  removeMachineProfile(@Param('id') id: string) {
    this.settingsService.removeMachineProfile(id);
    return { deleted: true };
  }

  @Post('general/filament-prices')
  addFilamentPrice(@Body() data: FilamentPriceDto) {
    return this.settingsService.addFilamentPrice(data as never);
  }

  @Patch('general/filament-prices/:id')
  updateFilamentPrice(
    @Param('id') id: string,
    @Body() data: UpdateFilamentPriceDto,
  ) {
    return this.settingsService.updateFilamentPrice(id, data);
  }

  @Delete('general/filament-prices/:id')
  removeFilamentPrice(@Param('id') id: string) {
    this.settingsService.removeFilamentPrice(id);
    return { deleted: true };
  }

  @Post('general/resin-prices')
  addResinPrice(@Body() data: ResinPriceDto) {
    return this.settingsService.addResinPrice(data as never);
  }

  @Patch('general/resin-prices/:id')
  updateResinPrice(@Param('id') id: string, @Body() data: UpdateResinPriceDto) {
    return this.settingsService.updateResinPrice(id, data);
  }

  @Delete('general/resin-prices/:id')
  removeResinPrice(@Param('id') id: string) {
    this.settingsService.removeResinPrice(id);
    return { deleted: true };
  }

  @Post('general/filament-types')
  addFilamentType(@Body() data: FilamentTypeConfigDto) {
    return this.settingsService.addFilamentType(data);
  }

  @Patch('general/filament-types/:id')
  updateFilamentType(
    @Param('id') id: string,
    @Body() data: UpdateFilamentTypeConfigDto,
  ) {
    return this.settingsService.updateFilamentType(id, data);
  }

  @Delete('general/filament-types/:id')
  removeFilamentType(@Param('id') id: string) {
    this.settingsService.removeFilamentType(id);
    return { deleted: true };
  }

  @Post('general/resin-types')
  addResinType(@Body() data: ResinTypeConfigDto) {
    return this.settingsService.addResinType(data);
  }

  @Patch('general/resin-types/:id')
  updateResinType(
    @Param('id') id: string,
    @Body() data: UpdateResinTypeConfigDto,
  ) {
    return this.settingsService.updateResinType(id, data);
  }

  @Delete('general/resin-types/:id')
  removeResinType(@Param('id') id: string) {
    this.settingsService.removeResinType(id);
    return { deleted: true };
  }

  @Post('general/colors')
  addColor(@Body() data: ColorConfigDto) {
    return this.settingsService.addColor(data);
  }

  @Patch('general/colors/:id')
  updateColor(@Param('id') id: string, @Body() data: UpdateColorConfigDto) {
    return this.settingsService.updateColor(id, data);
  }

  @Delete('general/colors/:id')
  removeColor(@Param('id') id: string) {
    this.settingsService.removeColor(id);
    return { deleted: true };
  }

  @Post('general/power-consumptions')
  addPowerConsumption(@Body() data: PowerConsumptionEntryDto) {
    return this.settingsService.addPowerConsumption(data);
  }

  @Patch('general/power-consumptions/:id')
  updatePowerConsumption(
    @Param('id') id: string,
    @Body() data: UpdatePowerConsumptionEntryDto,
  ) {
    return this.settingsService.updatePowerConsumption(id, data);
  }

  @Delete('general/power-consumptions/:id')
  removePowerConsumption(@Param('id') id: string) {
    this.settingsService.removePowerConsumption(id);
    return { deleted: true };
  }

  @Post('general/machine-costs')
  addMachineCost(@Body() data: MachineCostEntryDto) {
    return this.settingsService.addMachineCost(data);
  }

  @Patch('general/machine-costs/:id')
  updateMachineCost(
    @Param('id') id: string,
    @Body() data: UpdateMachineCostEntryDto,
  ) {
    return this.settingsService.updateMachineCost(id, data);
  }

  @Delete('general/machine-costs/:id')
  removeMachineCost(@Param('id') id: string) {
    this.settingsService.removeMachineCost(id);
    return { deleted: true };
  }

  @AdminOnly(false)
  @Post('supply-default-price')
  getSupplyDefaultPrice(@Body() data: SupplyDefaultPriceDto) {
    return this.costCalculator.getUnitPriceForSupply(
      data.category,
      data.brand,
      data.filamentType as import('../common/enums').FilamentType,
      data.resinType,
    );
  }

  @Post('reset-database')
  resetDatabase(@Req() request: Request, @Body() body: ResetDatabaseDto) {
    return this.settingsService.resetDatabase(body.code, request.appUser);
  }
}
