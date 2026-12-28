import { Module } from '@nestjs/common';
import { StoreModule } from '../store/store.module';
import { TiendanubeClient } from './tiendanube.client';
import { TiendanubeController } from './tiendanube.controller';

@Module({
  imports: [StoreModule],
  controllers: [TiendanubeController],
  providers: [TiendanubeClient],
})
export class TiendanubeModule {}
