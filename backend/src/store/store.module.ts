import { forwardRef, Global, Module } from '@nestjs/common';
import { RealtimeModule } from '../realtime/realtime.module';
import {
  CategoryRepository,
  ChatRepository,
  CustomerRepository,
  FairRepository,
  OrderRepository,
  ProductRepository,
  QuoteRepository,
  RetailSaleRepository,
  SupplyRepository,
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
    SupplyRepository,
    TreasuryExpenseRepository,
    TiendanubeLinkRepository,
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
    SupplyRepository,
    TreasuryExpenseRepository,
    TiendanubeLinkRepository,
  ],
})
export class StoreModule {}
