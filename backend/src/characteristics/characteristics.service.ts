import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Characteristic, CharacteristicOption } from '../common/interfaces';
import { normalizeName } from '../common/utils/normalize-name.util';
import {
  CharacteristicRepository,
  ProductRepository,
  SupplyRepository,
} from '../store/repositories';
import { StorePersistenceService } from '../store/store-persistence.service';
import { CharacteristicDto } from './dto/characteristic.dto';

const NOT_READY_MESSAGE =
  'Todavía no se pueden cambiar las características: falta actualizar la base de datos y reiniciar la app.';
const RESERVED_NAMES = ['color', 'marca'];
const MAX_LENGTH = 60;

export type CharacteristicView = Characteristic & {
  usedOptionIds: string[];
  suppliesCount: number;
  productsCount: number;
};

@Injectable()
export class CharacteristicsService {
  constructor(
    private readonly characteristics: CharacteristicRepository,
    private readonly supplies: SupplyRepository,
    private readonly persistence: StorePersistenceService,
    private readonly products: ProductRepository,
  ) {}

  findAll(): CharacteristicView[] {
    return this.characteristics.findAll().map((item) => this.toView(item));
  }

  create(data: CharacteristicDto): CharacteristicView {
    this.assertWritable();
    const name = this.validName(data.name);
    const options = this.validOptions(data.options ?? [], []);
    const forSupplies = data.forSupplies === true;
    const forProducts = data.forProducts === true;
    this.assertHasUse(forSupplies, forProducts);
    return this.toView(
      this.characteristics.create({
        name,
        options,
        forSupplies,
        forProducts,
        chosenOnSale: data.chosenOnSale === true,
      }),
    );
  }

  update(id: string, data: CharacteristicDto): CharacteristicView {
    this.assertWritable();
    // Sin insumos y productos cargados no se puede saber qué está en uso.
    this.assertUsageLoaded();
    const characteristic = this.find(id);
    const usage = this.usage(id);
    const products = this.productUsage(id);

    // Se valida todo antes de cambiar algo.
    const name =
      data.name != null ? this.validName(data.name, characteristic) : undefined;
    const options =
      data.options != null
        ? this.validOptions(data.options, characteristic.options)
        : undefined;
    const forSupplies = data.forSupplies ?? characteristic.forSupplies;
    const forProducts = data.forProducts ?? characteristic.forProducts;
    this.assertHasUse(forSupplies, forProducts);
    if (!forSupplies && usage.length) {
      throw new BadRequestException(
        `No se puede sacar de insumos: la ${usedBySupplies(usage.length)}`,
      );
    }
    if (!forProducts && products.length) {
      throw new BadRequestException(
        `No se puede sacar de productos: la ${usedByProducts(products.length)}`,
      );
    }
    if (options) {
      const kept = new Set(options.map((option) => option.id));
      for (const option of characteristic.options) {
        if (kept.has(option.id)) continue;
        const count = usage.filter((used) => used === option.id).length;
        if (count) {
          throw new BadRequestException(
            `No se puede borrar «${option.label}»: la ${usedBySupplies(count)}`,
          );
        }
        const inProducts = products.filter((ids) =>
          ids.includes(option.id),
        ).length;
        if (inProducts) {
          throw new BadRequestException(
            `No se puede borrar «${option.label}»: la ${usedByProducts(inProducts)}`,
          );
        }
      }
    }

    if (name) characteristic.name = name;
    if (options) characteristic.options = options;
    characteristic.forSupplies = forSupplies;
    characteristic.forProducts = forProducts;
    characteristic.chosenOnSale =
      data.chosenOnSale ?? characteristic.chosenOnSale;
    return this.toView(characteristic);
  }

  remove(id: string): void {
    this.assertWritable();
    this.assertUsageLoaded();
    this.find(id);
    const count = this.usage(id).length;
    if (count) {
      throw new BadRequestException(
        `No se puede eliminar: la ${usedBySupplies(count)}`,
      );
    }
    const products = this.productUsage(id).length;
    if (products) {
      throw new BadRequestException(
        `No se puede eliminar: la ${usedByProducts(products)}`,
      );
    }
    this.characteristics.remove(id);
  }

  private find(id: string): Characteristic {
    const characteristic = this.characteristics.findById(id);
    if (!characteristic) {
      throw new NotFoundException('La característica no existe');
    }
    return characteristic;
  }

  /** Opción elegida por cada insumo que usa la característica. */
  private usage(id: string): string[] {
    return this.supplies.findAll().flatMap((supply) => {
      const value = supply.characteristics?.find(
        (item) => item.characteristicId === id,
      );
      return value ? [value.optionId] : [];
    });
  }

  /** Opciones marcadas por cada producto que usa la característica. */
  private productUsage(id: string): string[][] {
    return this.products.findAll().flatMap((product) => {
      const value = product.characteristics?.find(
        (item) => item.characteristicId === id,
      );
      return value ? [value.optionIds] : [];
    });
  }

  private toView(characteristic: Characteristic): CharacteristicView {
    const usage = this.usage(characteristic.id);
    const products = this.productUsage(characteristic.id);
    return {
      ...characteristic,
      usedOptionIds: [...new Set([...usage, ...products.flat()])],
      suppliesCount: usage.length,
      productsCount: products.length,
    };
  }

  private validName(
    value: string | undefined,
    current?: Characteristic,
  ): string {
    const name = value?.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');
    if (name.length > MAX_LENGTH) {
      throw new BadRequestException(
        `El nombre no puede superar los ${MAX_LENGTH} caracteres`,
      );
    }
    if (RESERVED_NAMES.includes(normalizeName(name))) {
      throw new BadRequestException(
        'Color y Marca ya tienen su propia lista en Ajustes',
      );
    }
    if (this.characteristics.nameExists(name, current?.id)) {
      throw new BadRequestException(
        'Ya existe una característica con ese nombre',
      );
    }
    return name;
  }

  /** Lista completa: con id conserva la opción, sin id la crea. */
  private validOptions(
    values: { id?: string; label?: string }[],
    current: CharacteristicOption[],
  ): CharacteristicOption[] {
    if (!values.length) {
      throw new BadRequestException('Agregá al menos una opción');
    }
    const ids = new Set<string>();
    const labels = new Set<string>();
    return values.map((value) => {
      const label = value.label?.trim();
      if (!label) {
        throw new BadRequestException('Las opciones no pueden estar vacías');
      }
      if (label.length > MAX_LENGTH) {
        throw new BadRequestException(
          `Cada opción puede tener hasta ${MAX_LENGTH} caracteres`,
        );
      }
      const key = normalizeName(label);
      if (labels.has(key)) {
        throw new BadRequestException(`La opción «${label}» está repetida`);
      }
      labels.add(key);
      if (value.id) {
        if (!current.some((option) => option.id === value.id)) {
          throw new BadRequestException(
            `La opción «${label}» no es de esta característica`,
          );
        }
        if (ids.has(value.id)) {
          throw new BadRequestException(`La opción «${label}» está repetida`);
        }
        ids.add(value.id);
      }
      return { id: value.id || `opt-${randomUUID().slice(0, 8)}`, label };
    });
  }

  private assertHasUse(forSupplies: boolean, forProducts: boolean): void {
    if (!forSupplies && !forProducts) {
      throw new BadRequestException(
        'Elegí si va en insumos, productos o ambos',
      );
    }
  }

  /** Sin la tabla se puede usar la app, pero no guardar características. */
  private assertWritable(): void {
    if (!this.persistence.isCollectionAvailable('characteristics')) {
      throw new BadRequestException(NOT_READY_MESSAGE);
    }
  }

  private assertUsageLoaded(): void {
    if (
      !this.persistence.isCollectionAvailable('supplies') ||
      !this.persistence.isCollectionAvailable('products')
    ) {
      throw new BadRequestException(NOT_READY_MESSAGE);
    }
  }
}

function usedBySupplies(count: number): string {
  return count === 1 ? 'usa 1 insumo' : `usan ${count} insumos`;
}

function usedByProducts(count: number): string {
  return count === 1 ? 'usa 1 producto' : `usan ${count} productos`;
}
