import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ProductType } from '../common/enums';
import { Category } from '../common/interfaces';
import { normalizeName } from '../common/utils/normalize-name.util';
import {
  CategoryRepository,
  ProductRepository,
  TiendanubeCategoryLinkRepository,
} from '../store/repositories';
import { StorePersistenceService } from '../store/store-persistence.service';

const NOT_READY_MESSAGE =
  'Todavía no se pueden cambiar las categorías: falta actualizar la base de datos y reiniciar la app.';
const NOT_SAVED_MESSAGE =
  'La unión no se pudo guardar. Probá de nuevo en un momento.';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly products: ProductRepository,
    private readonly links: TiendanubeCategoryLinkRepository,
    private readonly persistence: StorePersistenceService,
  ) {}

  findAll(type?: ProductType): Category[] {
    return this.categories.findAll(type);
  }

  findOne(id: string): Category {
    const category = this.categories.findById(id);
    if (!category) {
      throw new NotFoundException(`Categoría ${id} no encontrada`);
    }
    return category;
  }

  create(data: {
    name: string;
    productTypes: ProductType[];
    parentId?: string | null;
  }): Category {
    this.assertWritable();
    const name = data.name?.trim();
    if (!name) {
      throw new BadRequestException('El nombre es obligatorio');
    }
    if (!data.productTypes?.length) {
      throw new BadRequestException('Seleccioná al menos un tipo de producto');
    }
    if (this.categories.nameExists(name)) {
      throw new BadRequestException('Ya existe una categoría con ese nombre');
    }
    if (data.parentId != null) this.assertParent(data.parentId);
    return this.categories.create({
      name,
      productTypes: data.productTypes,
      parentId: data.parentId ?? null,
    });
  }

  update(
    id: string,
    data: {
      name?: string;
      productTypes?: ProductType[];
      parentId?: string | null;
    },
  ): Category {
    this.assertWritable();
    const category = this.findOne(id);
    const name = data.name?.trim();
    // Se valida todo antes de cambiar algo.
    if (data.name !== undefined) {
      if (!name) {
        throw new BadRequestException('El nombre es obligatorio');
      }
      // Sin cambio de nombre no se frena por repetidos que ya existían.
      if (
        normalizeName(name) !== normalizeName(category.name) &&
        this.categories.nameExists(name, id)
      ) {
        throw new BadRequestException('Ya existe una categoría con ese nombre');
      }
    }
    if (data.productTypes !== undefined && !data.productTypes?.length) {
      throw new BadRequestException('Seleccioná al menos un tipo de producto');
    }
    if (data.parentId != null) this.assertParent(data.parentId, id);

    if (name) category.name = name;
    if (data.productTypes !== undefined) {
      category.productTypes = data.productTypes;
    }
    if (data.parentId !== undefined) category.parentId = data.parentId;
    return category;
  }

  remove(id: string): void {
    this.assertWritable();
    this.findOne(id);
    if (this.categories.childrenOf(id).length) {
      throw new BadRequestException(
        'No se puede eliminar: tiene subcategorías',
      );
    }
    if (this.categories.isUsedByProducts(id)) {
      throw new BadRequestException(
        'No se puede eliminar: hay productos usando esta categoría',
      );
    }
    this.links.repoint(id, null);
    this.categories.remove(id);
  }

  /** Pasa todo lo de `id` a `targetId` y borra `id`. */
  async merge(id: string, targetId: string): Promise<Category> {
    this.assertWritable();
    const source = this.findOne(id);
    const target = this.findOne(targetId);
    if (source.id === target.id) {
      throw new BadRequestException('Elegí otra categoría para unir');
    }
    const children = this.categories.childrenOf(source.id);
    const targetIsChild = target.parentId === source.id;
    if (target.parentId && !targetIsChild && children.length) {
      throw new BadRequestException(
        `«${target.name}» es una subcategoría y «${source.name}» tiene subcategorías: elegí una categoría principal o mové antes las subcategorías.`,
      );
    }

    // La hija que absorbe a su madre ocupa su lugar.
    if (targetIsChild) target.parentId = source.parentId ?? null;
    for (const child of children) {
      if (child.id !== target.id) child.parentId = target.id;
    }
    target.productTypes = [
      ...new Set([...target.productTypes, ...source.productTypes]),
    ];
    for (const product of this.products.findAll()) {
      if (!product.categoryIds?.includes(source.id)) continue;
      product.categoryIds = [
        ...new Set(
          product.categoryIds.map((categoryId) =>
            categoryId === source.id ? target.id : categoryId,
          ),
        ),
      ];
    }
    this.links.repoint(source.id, target.id);
    this.categories.remove(source.id);

    const saved = await this.persistence.persistAndConfirm([
      'categories',
      'products',
      'tiendanubeCategoryLinks',
    ]);
    if (!saved) throw new ServiceUnavailableException(NOT_SAVED_MESSAGE);
    return target;
  }

  /** Solo hay un nivel: el padre es principal y quien cuelga no tiene hijas. */
  private assertParent(parentId: string, id?: string): void {
    if (parentId === id) {
      throw new BadRequestException(
        'Una categoría no puede ser subcategoría de sí misma',
      );
    }
    const parent = this.categories.findById(parentId);
    if (!parent) {
      throw new BadRequestException('La categoría principal no existe');
    }
    if (parent.parentId) {
      throw new BadRequestException(
        `«${parent.name}» ya es una subcategoría: solo hay un nivel`,
      );
    }
    if (id && this.categories.childrenOf(id).length) {
      throw new BadRequestException(
        'Tiene subcategorías: no puede pasar a ser subcategoría',
      );
    }
  }

  /** Sin la columna nueva las categorías se leen pero no se pueden guardar. */
  private assertWritable(): void {
    if (!this.persistence.isCollectionAvailable('categories')) {
      throw new BadRequestException(NOT_READY_MESSAGE);
    }
  }
}
