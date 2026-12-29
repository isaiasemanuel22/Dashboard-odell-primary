import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { StoreCollection } from './store.collections';
import { StorePersistenceService } from './store-persistence.service';

const NOT_READY_MESSAGE =
  'Todavía no se puede guardar: falta actualizar la base de datos y reiniciar la app.';

/** Ruta → colecciones que escribe y que dependen de columnas nuevas (§31). */
const WRITES: Record<string, StoreCollection[]> = {
  products: ['products'],
  orders: ['orders', 'products'],
  quotes: ['quotes', 'orders', 'products'],
  sales: ['retailSales', 'products'],
  'print-jobs': ['orders', 'products'],
};

/**
 * Sin las columnas nuevas (falta el db push) esas colecciones no se guardan:
 * se rechaza el cambio en vez de dejarlo solo en memoria.
 */
@Injectable()
export class SchemaReadyGuard implements CanActivate {
  constructor(private readonly persistence: StorePersistenceService) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context
      .switchToHttp()
      .getRequest<{ method: string; originalUrl: string }>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
    const path = request.originalUrl.split('?')[0];
    // Las vistas previas no guardan nada.
    if (/preview/.test(path)) return true;
    const resource = /^\/(?:api\/)?([^/]+)/.exec(path)?.[1] ?? '';
    const collections = WRITES[resource] ?? [];
    if (
      collections.some(
        (collection) => !this.persistence.isCollectionAvailable(collection),
      )
    ) {
      throw new BadRequestException(NOT_READY_MESSAGE);
    }
    return true;
  }
}
