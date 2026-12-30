import { Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module';
import { SettingsModule } from '../settings/settings.module';
import { UploadModule } from '../upload/upload.module';
import { ProductFilesCleanupService } from './product-files-cleanup.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  imports: [PricingModule, SettingsModule, UploadModule],
  controllers: [ProductsController],
  providers: [ProductsService, ProductFilesCleanupService],
  exports: [ProductsService, ProductFilesCleanupService],
})
export class ProductsModule {}
