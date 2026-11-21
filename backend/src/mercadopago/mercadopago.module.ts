import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { QuotesModule } from '../quotes/quotes.module';
import { SalesModule } from '../sales/sales.module';
import { UsersModule } from '../users/users.module';
import { HttpMercadoPagoClient } from './http-mercadopago.client';
import { MERCADO_PAGO_CLIENT } from './mercadopago.client';
import { MercadoPagoController } from './mercadopago.controller';
import { MercadoPagoService } from './mercadopago.service';
import { MercadoPagoWebhookController } from './mercadopago-webhook.controller';

@Module({
  imports: [OrdersModule, QuotesModule, SalesModule, UsersModule],
  controllers: [MercadoPagoController, MercadoPagoWebhookController],
  providers: [
    MercadoPagoService,
    { provide: MERCADO_PAGO_CLIENT, useClass: HttpMercadoPagoClient },
  ],
  exports: [MercadoPagoService],
})
export class MercadoPagoModule {}
