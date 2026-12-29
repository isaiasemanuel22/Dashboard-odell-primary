import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { SupplyCategory } from '../common/enums';
import {
  BatchSuppliesDto,
  CreateSupplyDto,
  SupplyDefaultPriceDto,
  UpdateSupplyDto,
} from '../common/dto';
import { SuppliesService } from './supplies.service';

@Controller('supplies')
export class SuppliesController {
  constructor(private readonly suppliesService: SuppliesService) {}

  @Get()
  findAll(@Query('category') category?: SupplyCategory) {
    return this.suppliesService.presentAll(
      this.suppliesService.findAll(category),
    );
  }

  @Get('low-stock')
  findLowStock() {
    return this.suppliesService.presentAll(this.suppliesService.findLowStock());
  }

  @Get('price-changes')
  getPriceChanges(@Query('days') days?: string) {
    const parsed = days === undefined ? 90 : Number(days);
    return this.suppliesService.getPriceChanges(parsed);
  }

  @Get('reorder')
  getReorder() {
    return this.suppliesService.getReorder();
  }

  @Get('reorder/summary')
  getReorderSummary() {
    const full = this.suppliesService.getReorder();
    return {
      openSpools: full.openSpools,
      urgentCount: full.urgentCount,
      total: full.rows.length,
    };
  }

  @Post('default-price')
  getDefaultPrice(@Body() data: SupplyDefaultPriceDto) {
    return this.suppliesService.resolveDefaultPrice(data as never);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.suppliesService.present(this.suppliesService.findOne(id));
  }

  @Post()
  create(@Body() data: CreateSupplyDto) {
    return this.suppliesService.present(
      this.suppliesService.create(data as never),
    );
  }

  @Post('batch')
  createBatch(@Body() data: BatchSuppliesDto) {
    return this.suppliesService.presentAll(
      this.suppliesService.createBatch(data.base as never, data.items),
    );
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() data: UpdateSupplyDto) {
    return this.suppliesService.present(
      this.suppliesService.update(id, data as never),
    );
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    this.suppliesService.remove(id);
    return { deleted: true };
  }
}
