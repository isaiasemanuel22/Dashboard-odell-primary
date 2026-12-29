import { NotFoundException } from '@nestjs/common';
import { Product } from '../common/interfaces';
import { serviceTypeFromProduct } from '../common/service-type.util';
import { productSalePrice } from '../common/utils/product-discount.util';
import { COLOR_CHARACTERISTIC_ID } from '../products/product-variants.util';
import { StoreService } from '../store/store.service';

/** Producto publicado del catálogo; si no está, 404. */
export function findPublishedProduct(
  store: StoreService,
  productId: string,
): Product {
  const product = store.products.find(
    (item) => item.id === productId && item.published !== false,
  );
  if (!product) {
    throw new NotFoundException(`Producto ${productId} no encontrado`);
  }
  return product;
}

/** Línea de presupuesto con el precio de catálogo del producto. */
export function catalogLine(product: Product, quantity: number) {
  return {
    serviceType: serviceTypeFromProduct(product),
    productId: product.id,
    productName: product.name,
    quantity,
    // Con características, 0 = precio de lo que se complete al cargar la línea.
    unitPrice: product.characteristics?.length ? 0 : productSalePrice(product),
  };
}

/** Opciones que vende el producto, por nombre; undefined si no tiene (§31). */
export function productOptions(store: StoreService, product: Product) {
  return product.characteristics?.map((config) => {
    const isColor = config.characteristicId === COLOR_CHARACTERISTIC_ID;
    const source = store.characteristics.find(
      (item) => item.id === config.characteristicId,
    );
    const labels = isColor
      ? (store.generalSettings.colors ?? []).map((color) => ({
          id: color.id,
          label: color.name,
        }))
      : (source?.options ?? []);
    return {
      nombre: isColor ? 'Color' : (source?.name ?? config.characteristicId),
      opciones: labels
        .filter((option) => config.optionIds.includes(option.id))
        .map((option) => option.label),
    };
  });
}
