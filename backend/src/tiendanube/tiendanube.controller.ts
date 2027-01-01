import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Get,
  Logger,
  Param,
  Post,
} from '@nestjs/common';
import { AdminOnly } from '../auth/admin-only.decorator';
import { AppConfigService } from '../config/app-config.service';
import {
  ProductRepository,
  TiendanubeLinkRepository,
} from '../store/repositories';
import { StockChoiceDto } from './dto/stock-choice.dto';
import { ProductPricingService } from '../products/product-pricing.service';
import { comparePrices, localizedText } from './price-comparison.util';
import type { PriceComparison } from './price-comparison.util';
import { TiendanubeImportService } from './tiendanube-import.service';
import {
  NOT_CONFIGURED_MESSAGE,
  TiendanubePublicationService,
} from './tiendanube-publication.service';
import type {
  PublicationPreview,
  PublicationResult,
  PublicationState,
} from './tiendanube-publication.service';
import type {
  ImportResult,
  MissingProducts,
  StoreCatalog,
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

/**
 * Tiendanube (§29.6). La tienda solo se modifica al publicar, ocultar o
 * actualizar un producto; el resto son lecturas.
 */
@Controller('tiendanube')
export class TiendanubeController {
  private readonly logger = new Logger(TiendanubeController.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly client: TiendanubeClient,
    private readonly products: ProductRepository,
    private readonly links: TiendanubeLinkRepository,
    private readonly importer: TiendanubeImportService,
    private readonly publication: TiendanubePublicationService,
    private readonly pricing: ProductPricingService,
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
        this.products.findAll().map((product) => ({
          ...product,
          supplyPricing: this.pricing.productSupplyPricing(product),
        })),
        storeProducts,
        'es',
        this.links.findAll(),
        this.importer.variantContext(),
      ),
    };
  }

  @Get('products/missing')
  async missingProducts(): Promise<MissingProducts> {
    return this.importer.preview(await this.loadStoreCatalog());
  }

  @AdminOnly()
  @Post('products/import')
  async importProducts(): Promise<ImportResult> {
    this.assertConfigured();
    return this.importer.import(() => this.loadStoreCatalog());
  }

  @Get('products/state')
  productsState(): Promise<PublicationState> {
    return this.publication.state();
  }

  @Get('products/:id/preview')
  previewProduct(@Param('id') id: string): Promise<PublicationPreview> {
    return this.publication.preview(id);
  }

  @AdminOnly()
  @Post('products/:id/publish')
  publishProduct(
    @Param('id') id: string,
    @Body() choice: StockChoiceDto,
  ): Promise<PublicationResult> {
    return this.publication.publish(id, choice?.unlimitedStock);
  }

  @AdminOnly()
  @Post('products/:id/unpublish')
  unpublishProduct(@Param('id') id: string): Promise<PublicationResult> {
    return this.publication.unpublish(id);
  }

  @AdminOnly()
  @Post('products/:id/update')
  updateProduct(
    @Param('id') id: string,
    @Body() choice: StockChoiceDto,
  ): Promise<PublicationResult> {
    return this.publication.update(id, choice?.unlimitedStock);
  }

  private assertConfigured(): void {
    if (!this.config.tiendanubeConfigured) {
      throw new BadRequestException(NOT_CONFIGURED_MESSAGE);
    }
  }

  private listStoreProducts(): Promise<TiendanubeProduct[]> {
    return this.read(() => this.client.listProducts());
  }

  private async loadStoreCatalog(): Promise<StoreCatalog> {
    // De a una, para no chocar con el límite de consultas de la tienda.
    const products = await this.listStoreProducts();
    const categories = await this.read(() => this.client.listCategories());
    return { products, categories };
  }

  private async read<T>(request: () => Promise<T>): Promise<T> {
    this.assertConfigured();
    try {
      return await request();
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
