import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  Query,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { AppConfigService } from '../config/app-config.service';
import { verifyMercadoPagoSignature } from './mercadopago-signature.util';
import { MercadoPagoService } from './mercadopago.service';

interface MpWebhookBody {
  type?: string;
  topic?: string;
  action?: string;
  data?: { id?: string | number };
}

/** Aviso de pago de Mercado Pago. Sin login: se valida la firma. */
@Public()
@Controller('mercadopago/webhook')
export class MercadoPagoWebhookController {
  private readonly logger = new Logger(MercadoPagoWebhookController.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly mercadoPago: MercadoPagoService,
  ) {}

  @Post()
  @HttpCode(200)
  async receive(
    @Headers('x-signature') signature: string | undefined,
    @Headers('x-request-id') requestId: string | undefined,
    @Query() query: Record<string, string | undefined>,
    @Body() body: MpWebhookBody,
  ): Promise<{ ok: true }> {
    const dataId =
      query['data.id'] ??
      (body?.data?.id !== undefined ? String(body.data.id) : '');
    const secret = this.config.mpWebhookSecret;
    if (!secret) {
      if (this.config.isProduction) {
        throw new ServiceUnavailableException('Falta MP_WEBHOOK_SECRET');
      }
      this.logger.warn(
        'Webhook de Mercado Pago sin validar firma (falta MP_WEBHOOK_SECRET)',
      );
    } else if (
      !verifyMercadoPagoSignature({
        signature,
        requestId,
        dataId: query['data.id'] ?? dataId,
        secret,
      })
    ) {
      throw new UnauthorizedException('Firma inválida');
    }
    const type = body?.type ?? query.type ?? body?.topic ?? query.topic ?? '';
    await this.mercadoPago.handleNotification(type, dataId);
    return { ok: true };
  }
}
