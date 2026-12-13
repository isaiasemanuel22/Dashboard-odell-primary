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
import { AdminOnly } from '../auth/admin-only.decorator';
import { ApiScopes } from '../auth/api-scopes.decorator';
import { ProductType } from '../common/enums';
import {
  BulkPriceDto,
  CreateProductDto,
  ProductPricingInputDto,
  UpdateProductDto,
} from '../common/dto';
import { ProductsService } from './products.service';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @ApiScopes('catalogo:leer')
  @Get()
  findAll(@Query('type') type?: ProductType, @Query('all') all?: string) {
    const includeUnpublished = all === 'true' || all === '1';
    return this.productsService.findAll(type, includeUnpublished);
  }

  @Get('margin-alerts')
  getMarginAlerts() {
    return this.productsService.getMarginAlerts();
  }

  @Post('bulk-price/preview')
  previewBulkPrice(@Body() data: BulkPriceDto) {
    return this.productsService.previewBulkPrice(data);
  }

  @Post('bulk-price/apply')
  applyBulkPrice(@Body() data: BulkPriceDto) {
    return this.productsService.applyBulkPrice(data);
  }

  @Post('preview-pricing')
  previewPricing(@Body() data: ProductPricingInputDto) {
    return this.productsService.previewPricing(data);
  }

  @Get('pricing-fields')
  getPricingFields() {
    return this.productsService.getPricingFields();
  }

  @Post('sync-pricing')
  syncPricing() {
    return {
      fields: this.productsService.syncPricingToDatabase(),
    };
  }

  /** Antes de @Get(':id'). Piezas candidatas sin ciclos, con costo vigente. */
  @Get('component-candidates')
  getComponentCandidates(@Query('productId') productId?: string) {
    return this.productsService.getComponentCandidates(productId);
  }

  @Get(':id/overview')
  getOverview(@Param('id') id: string) {
    return this.productsService.getOverview(id);
  }

  @ApiScopes('catalogo:leer')
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.productsService.findOne(id);
  }

  @Post()
  create(@Body() data: CreateProductDto) {
    return this.productsService.create(data);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() data: UpdateProductDto) {
    return this.productsService.update(id, data);
  }

  @AdminOnly()
  @Delete(':id')
  remove(@Param('id') id: string) {
    this.productsService.remove(id);
    return { deleted: true };
  }
}
