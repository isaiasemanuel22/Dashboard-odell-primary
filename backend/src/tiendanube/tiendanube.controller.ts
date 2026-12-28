import {
  BadGatewayException,
  BadRequestException,
  Controller,
  Get,
  Logger,
  Post,
} from '@nestjs/common';
import { AdminOnly } from '../auth/admin-only.decorator';
import { AppConfigService } from '../config/app-config.service';
import {
  ProductRepository,
  TiendanubeLinkRepository,
} from '../store/repositories';
import { comparePrices, localizedText } from './price-comparison.util';
import type { PriceComparison } from './price-comparison.util';
import { TiendanubeImportService } from './tiendanube-import.service';
import type {
  ImportResult,
  MissingProducts,
} from './tiendanube-import.service';
import { TiendanubeClient, TiendanubeError } from './tiendanube.client';
import type { TiendanubeProduct } from './tiendanube.client';

export interface TiendanubeStatus {
  connected: boolean;
  tokenConfigured: boolean;
  storeIdConfigured: boolean;
  storeId: string | null;
  storeName: string | null;
  currency: string | null;
  error: string | null;
}

const NOT_CONFIGURED_MESSAGE =
  'Tiendanube no está configurada: faltan el token de acceso o el número de tienda (solo dígitos).';

/** Tiendanube (§29.6): a la tienda solo se la lee, nunca se la modifica. */
@Controller('tiendanube')
export class TiendanubeController {
  private readonly logger = new Logger(TiendanubeController.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly client: TiendanubeClient,
    private readonly products: ProductRepository,
    private readonly links: TiendanubeLinkRepository,
    private readonly importer: TiendanubeImportService,
  ) {}

  @Get('status')
  async status(): Promise<TiendanubeStatus> {
    const status: TiendanubeStatus = {
      connected: false,
      tokenConfigured: !!this.config.tiendanubeAccessToken,
      storeIdConfigured: !!this.config.tiendanubeStoreId,
      storeId: this.config.tiendanubeStoreId ?? null,
      storeName: null,
      currency: null,
      error: null,
    };
    if (!this.config.tiendanubeConfigured) {
      return { ...status, error: NOT_CONFIGURED_MESSAGE };
    }
    try {
      const store = await this.client.getStore();
      return {
        ...status,
        connected: true,
        storeName: localizedText(store.name, store.main_language),
        currency: store.main_currency ?? null,
      };
    } catch (error) {
      // El permiso que pide /store no está documentado: probar con productos.
      if (error instanceof TiendanubeError && error.status === 403) {
        try {
          await this.client.checkProductsAccess();
          return { ...status, connected: true };
        } catch (productsError) {
          return { ...status, error: this.describe(productsError) };
        }
      }
      return { ...status, error: this.describe(error) };
    }
  }

  @Get('price-comparison')
  async priceComparison(): Promise<{ comparedAt: string } & PriceComparison> {
    const storeProducts = await this.listStoreProducts();
    return {
      comparedAt: new Date().toISOString(),
      ...comparePrices(
        this.products.findAll(),
        storeProducts,
        'es',
        this.links.findAll(),
      ),
    };
  }

  @Get('products/missing')
  async missingProducts(): Promise<MissingProducts> {
    return this.importer.preview(await this.listStoreProducts());
  }

  @AdminOnly()
  @Post('products/import')
  async importProducts(): Promise<ImportResult> {
    this.assertConfigured();
    return this.importer.import(() => this.listStoreProducts());
  }

  private assertConfigured(): void {
    if (!this.config.tiendanubeConfigured) {
      throw new BadRequestException(NOT_CONFIGURED_MESSAGE);
    }
  }

  private async listStoreProducts(): Promise<TiendanubeProduct[]> {
    this.assertConfigured();
    try {
      return await this.client.listProducts();
    } catch (error) {
      // Siempre 502: un 401/403 de la tienda no es una sesión vencida nuestra.
      throw new BadGatewayException(this.describe(error));
    }
  }

  private describe(error: unknown): string {
    const message =
      error instanceof Error ? error.message : 'Error desconocido';
    this.logger.warn(`Tiendanube: ${message}`);
    return message;
  }
}
