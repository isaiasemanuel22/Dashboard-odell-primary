import { forwardRef, Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SchemaReadyGuard } from './schema-ready.guard';
import { RealtimeModule } from '../realtime/realtime.module';
import {
  CategoryRepository,
  CharacteristicRepository,
  PhotoBackgroundRepository,
  ChatRepository,
  CustomerRepository,
  FairRepository,
  OrderRepository,
  ProductRepository,
  QuoteRepository,
  RetailSaleRepository,
  SupplyRepository,
  TiendanubeCategoryLinkRepository,
  TiendanubeLinkRepository,
  TreasuryExpenseRepository,
} from './repositories';
import { StoreChangeService } from './store-change.service';
import { StorePersistenceService } from './store-persistence.service';
import { StoreService } from './store.service';

@Global()
@Module({
  imports: [forwardRef(() => RealtimeModule)],
  providers: [
    StoreService,
    StorePersistenceService,
    StoreChangeService,
    ChatRepository,
    CustomerRepository,
    FairRepository,
    OrderRepository,
    QuoteRepository,
    ProductRepository,
    RetailSaleRepository,
    CategoryRepository,
    CharacteristicRepository,
    PhotoBackgroundRepository,
    SupplyRepository,
    TreasuryExpenseRepository,
    TiendanubeLinkRepository,
    TiendanubeCategoryLinkRepository,
    { provide: APP_GUARD, useClass: SchemaReadyGuard },
  ],
  exports: [
    StoreService,
    StorePersistenceService,
    StoreChangeService,
    ChatRepository,
    CustomerRepository,
    FairRepository,
    OrderRepository,
    QuoteRepository,
    ProductRepository,
    RetailSaleRepository,
    CategoryRepository,
    CharacteristicRepository,
    PhotoBackgroundRepository,
    SupplyRepository,
    TreasuryExpenseRepository,
    TiendanubeLinkRepository,
    TiendanubeCategoryLinkRepository,
  ],
})
export class StoreModule {}
