import { Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module';
import { ProductsModule } from '../products/products.module';
import { StoreModule } from '../store/store.module';
import { TiendanubeImportService } from './tiendanube-import.service';
import { TiendanubePublicationService } from './tiendanube-publication.service';
import { TiendanubeClient } from './tiendanube.client';
import { TiendanubeController } from './tiendanube.controller';

@Module({
  imports: [StoreModule, ProductsModule, PricingModule],
  controllers: [TiendanubeController],
  providers: [
    TiendanubeClient,
    TiendanubeImportService,
    TiendanubePublicationService,
  ],
})
export class TiendanubeModule {}
