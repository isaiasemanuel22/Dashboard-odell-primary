import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CreateFairQrDto, CreatePaymentLinkDto } from '../common/dto';
import { publicBaseUrl } from '../common/utils/public-base-url.util';
import { AppConfigService } from '../config/app-config.service';
import { MercadoPagoService } from './mercadopago.service';

/** Links de pago, QR de feria y estado de la conexión con Mercado Pago (§29.6). */
@Controller('mercadopago')
export class MercadoPagoController {
  constructor(
    private readonly mercadoPago: MercadoPagoService,
    private readonly config: AppConfigService,
  ) {}

  private baseUrl(request: Request): string {
    return publicBaseUrl(request, this.config.publicBaseUrl);
  }

  @Get('status')
  status(@Req() request: Request) {
    return this.mercadoPago.getStatus(this.baseUrl(request));
  }

  @Get('links')
  list(@Query('kind') kind: string, @Query('refId') refId: string) {
    return this.mercadoPago.list(kind, refId);
  }

  @Get('links/:id')
  get(@Param('id') id: string) {
    return this.mercadoPago.get(id);
  }

  @Post('links')
  create(@Body() data: CreatePaymentLinkDto, @Req() request: Request) {
    return this.mercadoPago.create(
      data,
      this.baseUrl(request),
      request.user?.uid,
    );
  }

  @Post('links/:id/cancel')
  cancel(@Param('id') id: string) {
    return this.mercadoPago.cancel(id);
  }

  @Post('fair-qr')
  fairQr(@Body() data: CreateFairQrDto, @Req() request: Request) {
    return this.mercadoPago.createFairQr(
      data,
      this.baseUrl(request),
      request.user?.uid,
    );
  }

  @Post('setup-qr')
  setupQr(@Req() request: Request) {
    return this.mercadoPago.setupQr(this.baseUrl(request));
  }
}
