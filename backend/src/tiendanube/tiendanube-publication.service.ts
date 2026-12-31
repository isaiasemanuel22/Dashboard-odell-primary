import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Product } from '../common/interfaces';
import { AppConfigService } from '../config/app-config.service';
import { buildProductStockOverview } from '../products/product-stock.util';
import {
  TiendanubeCategoryLinkRepository,
  TiendanubeLinkRepository,
} from '../store/repositories';
import { StorePersistenceService } from '../store/store-persistence.service';
import { StoreService } from '../store/store.service';
import { localizedText } from './price-comparison.util';
import {
  AMBIGUOUS_MESSAGE,
  descriptionHtml,
  hasVariants,
  listingChanges,
  matchedProducts,
  missingCategoryWarning,
  NO_PRICE_MESSAGE,
  NO_VARIANT_MESSAGE,
  parseAmount,
  placeProduct,
  priceText,
  sameAmount,
  sortedImages,
  STOCK_CHOICE_MESSAGE,
  stockInput,
  stockText,
  storePromotion,
  storeStock,
  toListing,
  VARIANTS_MESSAGE,
  withOdellImages,
} from './store-publication.util';
import type { Listing, PublicationChange } from './store-publication.util';
import { TiendanubeClient, TiendanubeError } from './tiendanube.client';
import type {
  TiendanubeImage,
  TiendanubeProduct,
  TiendanubeProductInput,
  TiendanubeVariantInput,
} from './tiendanube.client';

export interface PublicationState {
  configured: boolean;
  products: {
    productId: string;
    storeProductId: number;
    published: boolean;
  }[];
}

export interface PublicationPreview {
  inStore: boolean;
  published: boolean | null;
  blockedReason: string | null;
  warnings: string[];
  changes: PublicationChange[];
  /**
   * En Odell el stock es 0: hay que elegir entre 0 y sin límite. `current` es
   * lo que tiene hoy la tienda; null si todavía no está.
   */
  stockChoice: { current: string | null } | null;
}

export interface PublicationResult {
  productId: string;
  storeProductId: number;
  published: boolean;
}

export const NOT_CONFIGURED_MESSAGE =
  'Tiendanube no está configurada: faltan el token de acceso o el número de tienda (solo dígitos).';

const CACHE_MS = 60_000;
/** Fotos que admite el alta; el resto se sube de a una. */
const IMAGES_ON_CREATE = 9;
const BUSY_MESSAGE =
  'Ya hay una operación en curso con este producto. Esperá a que termine.';
const NOT_IN_STORE_MESSAGE = 'Este producto no está en la tienda.';
const NOT_READY_MESSAGE =
  'Todavía no se puede publicar: falta actualizar la base de datos y reiniciar la app.';
const NOT_SAVED_MESSAGE =
  'El producto quedó en la tienda, pero no se pudo guardar el vínculo en Odell. Probá de nuevo en un momento.';
const PARTIAL_MESSAGE =
  'Puede haber quedado una parte aplicada en la tienda: revisala antes de probar de nuevo.';

/** Cuenta las escrituras de una acción, para avisar si quedó a medias. */
type Write = <T>(request: () => Promise<T>) => Promise<T>;

/** Publica, oculta y actualiza en la tienda, producto por producto (§29.6). */
@Injectable()
export class TiendanubePublicationService {
  private readonly logger = new Logger(TiendanubePublicationService.name);
  private readonly busy = new Set<string>();
  private publishing: Promise<unknown> = Promise.resolve();
  private cache: { products: TiendanubeProduct[]; expires: number } | null =
    null;
  private loading: Promise<TiendanubeProduct[]> | null = null;
  private generation = 0;

  constructor(
    private readonly config: AppConfigService,
    private readonly client: TiendanubeClient,
    private readonly store: StoreService,
    private readonly links: TiendanubeLinkRepository,
    private readonly categoryLinks: TiendanubeCategoryLinkRepository,
    private readonly persistence: StorePersistenceService,
  ) {}

  async state(): Promise<PublicationState> {
    if (!this.config.tiendanubeConfigured) {
      return { configured: false, products: [] };
    }
    const matched = matchedProducts(
      this.store.products,
      await this.cachedProducts(),
      this.links.findAll(),
    );
    return {
      configured: true,
      products: [...matched].map(([productId, { store }]) => ({
        productId,
        storeProductId: store.id,
        published: store.published !== false,
      })),
    };
  }

  async preview(productId: string): Promise<PublicationPreview> {
    this.assertConfigured();
    const product = this.findProduct(productId);
    const found = await this.locate(product);
    const store = found?.store;
    const blockedReason = this.blockedReason(product, store);
    const warnings: string[] = [];
    let changes: PublicationChange[] = [];
    const listing = this.listing(product);
    const asksStock = !blockedReason && listing.stock === 0;
    if (!store) {
      warnings.push(...this.categoriesFor(product).warnings);
    } else if (!blockedReason) {
      // El stock que hay que elegir no se cuenta como cambio.
      changes = listingChanges(listing, store).filter(
        ({ field }) => !(asksStock && field === 'stock'),
      );
    }
    return {
      inStore: !!store,
      published: store ? store.published !== false : null,
      blockedReason,
      warnings,
      changes,
      stockChoice: asksStock
        ? { current: store ? stockText(storeStock(store.variants![0])) : null }
        : null,
    };
  }

  publish(
    productId: string,
    unlimitedStock?: boolean,
  ): Promise<PublicationResult> {
    return this.act(productId, (product, write) =>
      // De a una: dos altas a la vez no ven la una a la otra.
      this.inTurn(async () => {
        const found = await this.locate(product);
        if (!found) return this.create(product, write, unlimitedStock);
        const { store } = found;
        if (store.published === false && !(Math.round(product.price) > 0)) {
          throw new BadRequestException(NO_PRICE_MESSAGE);
        }
        return this.onExisting(product, found, async () => {
          await write(() =>
            this.client.updateProduct(store.id, { published: true }),
          );
          return true;
        });
      }),
    );
  }

  unpublish(productId: string): Promise<PublicationResult> {
    return this.act(productId, async (product, write) => {
      const found = await this.locate(product);
      if (!found) throw new BadRequestException(NOT_IN_STORE_MESSAGE);
      return this.onExisting(product, found, async () => {
        await write(() =>
          this.client.updateProduct(found.store.id, { published: false }),
        );
        return false;
      });
    });
  }

  update(
    productId: string,
    unlimitedStock?: boolean,
  ): Promise<PublicationResult> {
    return this.act(productId, async (product, write) => {
      const found = await this.locate(product);
      if (!found) throw new BadRequestException(NOT_IN_STORE_MESSAGE);
      const { store } = found;
      const blocked = this.blockedReason(product, store);
      if (blocked) throw new BadRequestException(blocked);
      const listing = this.chosenListing(product, unlimitedStock);
      return this.onExisting(product, found, () =>
        this.apply(listing, store, write),
      );
    });
  }

  /** Manda solo lo que cambió y comprueba que haya quedado. */
  private async apply(
    listing: Listing,
    store: TiendanubeProduct,
    write: Write,
  ): Promise<boolean> {
    const changed = new Set(
      listingChanges(listing, store).map((change) => change.field),
    );
    if (!changed.size) return store.published !== false;

    const body: TiendanubeProductInput = {};
    if (changed.has('name')) body.name = { ...store.name, es: listing.name };
    if (changed.has('description')) {
      body.description = {
        ...store.description,
        es: descriptionHtml(listing.description),
      };
    }
    if (body.name || body.description) {
      await write(() => this.client.updateProduct(store.id, body));
    }

    const variant: TiendanubeVariantInput = {};
    if (changed.has('price')) variant.price = priceText(listing.price);
    if (changed.has('promotionalPrice')) {
      variant.promotional_price =
        listing.promotionalPrice === null
          ? ''
          : priceText(listing.promotionalPrice);
    }
    if (changed.has('stock')) Object.assign(variant, stockInput(listing.stock));
    if (Object.keys(variant).length) {
      await write(() =>
        this.client.updateVariant(store.id, store.variants![0].id, variant),
      );
    }

    if (changed.has('images')) {
      try {
        await this.syncImages(listing, store, write);
      } finally {
        // También a medias: las que ya subieron no se repiten.
        await this.persistImages();
      }
    }

    const after = await this.client.getProduct(store.id);
    const now = after.variants?.[0];
    const failed = [
      changed.has('name') &&
        localizedText(after.name)?.trim() !== listing.name &&
        'nombre',
      changed.has('price') &&
        !sameAmount(parseAmount(now?.price), listing.price) &&
        'precio',
      changed.has('promotionalPrice') &&
        !sameAmount(
          now ? storePromotion(now) : null,
          listing.promotionalPrice,
        ) &&
        'precio promocional',
      changed.has('stock') &&
        (!now || storeStock(now) !== listing.stock) &&
        'stock',
    ].filter(Boolean);
    if (failed.length) {
      throw new BadGatewayException(
        `Tiendanube no aplicó: ${failed.join(', ')}. ${PARTIAL_MESSAGE}`,
      );
    }
    return after.published !== false;
  }

  /** Primero sube lo que falta; recién con todo arriba borra lo que sobra. */
  private async syncImages(
    listing: Listing,
    store: TiendanubeProduct,
    write: Write,
  ): Promise<void> {
    const current = sortedImages(store);
    const kept = new Map<string, TiendanubeImage>();
    for (const image of current) {
      const src = image.src ?? '';
      if (listing.images.includes(src) && !kept.has(src)) kept.set(src, image);
    }

    const ids = new Map<string, number>();
    for (const [src, image] of kept) {
      if (image.id != null) ids.set(src, image.id);
    }
    const uploaded: number[] = [];
    for (const src of listing.images) {
      if (kept.has(src)) continue;
      const image = await write(() => this.client.addImage(store.id, src));
      this.rememberImage(store.id, image.id, src);
      ids.set(src, image.id);
      uploaded.push(image.id);
    }

    const keptImages = new Set(kept.values());
    for (const image of current) {
      if (keptImages.has(image) || image.id == null) continue;
      await write(() => this.client.deleteImage(store.id, image.id!));
      this.forgetImage(store.id, image.id);
    }

    // Las que quedaron conservan su orden y las nuevas van al final.
    const order = [
      ...current.flatMap((image) =>
        keptImages.has(image) && image.id != null ? [image.id] : [],
      ),
      ...uploaded,
    ];
    const wanted = listing.images.flatMap((src) => ids.get(src) ?? []);
    for (const [index, id] of wanted.entries()) {
      if (order[index] === id) continue;
      await write(() => this.client.moveImage(store.id, id, index + 1));
      order.splice(order.indexOf(id), 1);
      order.splice(index, 0, id);
    }
  }

  private async create(
    product: Product,
    write: Write,
    unlimitedStock?: boolean,
  ): Promise<PublicationResult> {
    const blocked = this.blockedReason(product);
    if (blocked) throw new BadRequestException(blocked);
    if (!this.linksAvailable()) {
      throw new BadRequestException(NOT_READY_MESSAGE);
    }
    const listing = this.chosenListing(product, unlimitedStock);
    const { ids } = this.categoriesFor(product);
    const created = await write(() =>
      this.client.createProduct({
        name: { es: listing.name },
        ...(listing.description
          ? { description: { es: descriptionHtml(listing.description) } }
          : {}),
        images: listing.images
          .slice(0, IMAGES_ON_CREATE)
          .map((src) => ({ src })),
        categories: ids,
        published: true,
        variants: [
          {
            price: priceText(listing.price),
            ...(listing.promotionalPrice === null
              ? {}
              : { promotional_price: priceText(listing.promotionalPrice) }),
            stock: listing.stock ?? 0,
          },
        ],
      }),
    );
    this.saveLink(product, created);
    const sent = listing.images.slice(0, IMAGES_ON_CREATE);
    const received = sortedImages(created);
    if (received.length === sent.length) {
      for (const [index, { id }] of received.entries()) {
        if (id != null) this.rememberImage(created.id, id, sent[index]);
      }
    }
    try {
      const variant = created.variants?.[0];
      if (listing.stock === null && variant) {
        // «Sin límite» no se puede mandar en el alta.
        await write(() =>
          this.client.updateVariant(created.id, variant.id, stockInput(null)),
        );
      }
      for (const src of listing.images.slice(IMAGES_ON_CREATE)) {
        const image = await write(() => this.client.addImage(created.id, src));
        this.rememberImage(created.id, image.id, src);
      }
    } finally {
      // Aunque falle una foto, el producto ya está en la tienda.
      await this.persistLink();
    }
    return {
      productId: product.id,
      storeProductId: created.id,
      published: true,
    };
  }

  /** Acción sobre uno que ya está: si se reconoció por nombre, se vincula. */
  private async onExisting(
    product: Product,
    found: { store: TiendanubeProduct; linked: boolean },
    run: () => Promise<boolean>,
  ): Promise<PublicationResult> {
    const link = !found.linked && this.linksAvailable();
    if (link) this.saveLink(product, found.store);
    let published: boolean;
    try {
      published = await run();
    } catch (error) {
      // El error que importa es el de la tienda, no el del vínculo.
      if (link) await this.persistLink().catch(() => undefined);
      throw error;
    }
    if (link) await this.persistLink();
    return {
      productId: product.id,
      storeProductId: found.store.id,
      published,
    };
  }

  private async act(
    productId: string,
    run: (product: Product, write: Write) => Promise<PublicationResult>,
  ): Promise<PublicationResult> {
    this.assertConfigured();
    const product = this.findProduct(productId);
    if (this.busy.has(productId)) throw new ConflictException(BUSY_MESSAGE);
    this.busy.add(productId);
    let applied = 0;
    let uncertain = false;
    const write: Write = async (request) => {
      try {
        const result = await request();
        applied++;
        return result;
      } catch (error) {
        // Sin respuesta o con error del servidor, pudo haberse aplicado.
        uncertain =
          error instanceof TiendanubeError &&
          (error.status === null || error.status >= 500);
        throw error;
      }
    };
    try {
      return await run(product, write);
    } catch (error) {
      if (!(error instanceof TiendanubeError)) throw error;
      const message = this.describe(error);
      throw new BadGatewayException(
        applied || uncertain ? `${message} ${PARTIAL_MESSAGE}` : message,
      );
    } finally {
      this.busy.delete(productId);
      this.invalidate();
    }
  }

  private inTurn<T>(run: () => Promise<T>): Promise<T> {
    const turn = this.publishing.then(run);
    this.publishing = turn.catch(() => undefined);
    return turn;
  }

  /** Lee la tienda de nuevo y ubica el producto. */
  private async locate(
    product: Product,
  ): Promise<{ store: TiendanubeProduct; linked: boolean } | null> {
    const storeProducts = await this.read(() => this.client.listProducts());
    const placement = placeProduct(
      product,
      this.store.products,
      storeProducts,
      this.links.findAll(),
    );
    if (placement.kind === 'ambiguous') {
      throw new ConflictException(AMBIGUOUS_MESSAGE);
    }
    if (placement.kind !== 'found') return null;
    const images = this.linkOf(placement.store.id)?.images;
    return { ...placement, store: withOdellImages(placement.store, images) };
  }

  /** Por qué no se puede crear ni actualizar; null si se puede. */
  private blockedReason(
    product: Product,
    store?: TiendanubeProduct,
  ): string | null {
    if (hasVariants(product, this.store.characteristics, store)) {
      return VARIANTS_MESSAGE;
    }
    if (!(Math.round(product.price) > 0)) return NO_PRICE_MESSAGE;
    if (store && !store.variants?.length) return NO_VARIANT_MESSAGE;
    return null;
  }

  private listing(product: Product): Listing {
    return toListing(
      product,
      buildProductStockOverview(this.store, product.id).available,
    );
  }

  /** Con stock 0 en Odell manda lo elegido; sin elección no se sigue. */
  private chosenListing(product: Product, unlimitedStock?: boolean): Listing {
    const listing = this.listing(product);
    if (listing.stock !== 0) return listing;
    if (unlimitedStock === undefined) {
      throw new BadRequestException(STOCK_CHOICE_MESSAGE);
    }
    return unlimitedStock ? { ...listing, stock: null } : listing;
  }

  /** Ids de la tienda de las categorías del producto y las que faltan. */
  private categoriesFor(product: Product) {
    const ids: number[] = [];
    const warnings: string[] = [];
    for (const categoryId of product.categoryIds ?? []) {
      const link = this.categoryLinks
        .findAll()
        .find((item) => item.categoryId === categoryId);
      if (link) {
        ids.push(Number(link.id));
        continue;
      }
      const category = this.store.categories.find((c) => c.id === categoryId);
      if (category) warnings.push(missingCategoryWarning(category.name));
    }
    return { ids, warnings };
  }

  private linksAvailable(): boolean {
    return this.persistence.isCollectionAvailable('tiendanubeLinks');
  }

  private saveLink(product: Product, store: TiendanubeProduct): void {
    this.links.save({
      id: String(store.id),
      variantId:
        store.variants?.length === 1 ? String(store.variants[0].id) : null,
      productId: product.id,
      imported: false,
      createdAt: new Date().toISOString(),
    });
  }

  private linkOf(storeId: number) {
    return this.links.findAll().find((link) => link.id === String(storeId));
  }

  private rememberImage(storeId: number, id: number, url: string): void {
    const link = this.linkOf(storeId);
    if (!link) return;
    this.links.save({ ...link, images: [...(link.images ?? []), { id, url }] });
  }

  private forgetImage(storeId: number, id: number): void {
    const link = this.linkOf(storeId);
    if (!link?.images) return;
    this.links.save({
      ...link,
      images: link.images.filter((image) => image.id !== id),
    });
  }

  /** Si no se guarda, a lo sumo se vuelven a subir: no es un error. */
  private async persistImages(): Promise<void> {
    await this.persistence
      .persistAndConfirm(['tiendanubeLinks'])
      .catch(() => false);
  }

  private async persistLink(): Promise<void> {
    if (!(await this.persistence.persistAndConfirm(['tiendanubeLinks']))) {
      throw new ServiceUnavailableException(NOT_SAVED_MESSAGE);
    }
  }

  private cachedProducts(): Promise<TiendanubeProduct[]> {
    if (this.cache && Date.now() < this.cache.expires) {
      return Promise.resolve(this.cache.products);
    }
    if (this.loading) return this.loading;
    const generation = this.generation;
    const loading = this.read(() => this.client.listProducts()).then(
      (products) => {
        // Si hubo una escritura mientras tanto, esto ya es viejo.
        if (generation === this.generation) {
          this.cache = { products, expires: Date.now() + CACHE_MS };
        }
        return products;
      },
    );
    const done = () => {
      if (this.loading === loading) this.loading = null;
    };
    this.loading = loading;
    loading.then(done, done);
    return loading;
  }

  private invalidate(): void {
    this.generation++;
    this.cache = null;
    this.loading = null;
  }

  private findProduct(productId: string): Product {
    const product = this.store.getProductById(productId);
    if (!product) throw new NotFoundException('Producto no encontrado');
    return product;
  }

  private assertConfigured(): void {
    if (!this.config.tiendanubeConfigured) {
      throw new BadRequestException(NOT_CONFIGURED_MESSAGE);
    }
  }

  private async read<T>(request: () => Promise<T>): Promise<T> {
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
