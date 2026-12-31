import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { BrandsModule } from './brands/brands.module';
import { CategoriesModule } from './categories/categories.module';
import { CharacteristicsModule } from './characteristics/characteristics.module';
import { PhotoBackgroundsModule } from './photo-backgrounds/photo-backgrounds.module';
import { CustomersModule } from './customers/customers.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { ImpresosModule } from './impresos/impresos.module';
import { OrdersModule } from './orders/orders.module';
import { QuotesModule } from './quotes/quotes.module';
import { CalendarModule } from './calendar/calendar.module';
import { PrintJobsModule } from './print-jobs/print-jobs.module';
import { ProductsModule } from './products/products.module';
import { FairsModule } from './fairs/fairs.module';
import { ChatsModule } from './chats/chats.module';
import { SalesModule } from './sales/sales.module';
import { SettingsModule } from './settings/settings.module';
import { StoreModule } from './store/store.module';
import { SuppliesModule } from './supplies/supplies.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { SpoolsModule } from './spools/spools.module';
import { TreasuryModule } from './treasury/treasury.module';
import { UploadModule } from './upload/upload.module';
import { RealtimeModule } from './realtime/realtime.module';
import { ReferenceDataModule } from './reference-data/reference-data.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { AlertsModule } from './alerts/alerts.module';
import { AgentApprovalsModule } from './agent-approvals/agent-approvals.module';
import { McpModule } from './mcp/mcp.module';
import { MetaModule } from './meta/meta.module';
import { AttendantModule } from './attendant/attendant.module';
import { TiendanubeModule } from './tiendanube/tiendanube.module';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    AuthModule,
    UsersModule,
    ApiKeysModule,
    HealthModule,
    StoreModule,
    RealtimeModule,
    ReferenceDataModule,
    DashboardModule,
    ProductsModule,
    BrandsModule,
    CategoriesModule,
    CharacteristicsModule,
    PhotoBackgroundsModule,
    SettingsModule,
    SuppliesModule,
    SuppliersModule,
    SpoolsModule,
    ImpresosModule,
    UploadModule,
    CustomersModule,
    OrdersModule,
    QuotesModule,
    CalendarModule,
    PrintJobsModule,
    SalesModule,
    FairsModule,
    ChatsModule,
    TreasuryModule,
    AlertsModule,
    AgentApprovalsModule,
    McpModule,
    MetaModule,
    AttendantModule,
    TiendanubeModule,
  ],
})
export class AppModule {}
