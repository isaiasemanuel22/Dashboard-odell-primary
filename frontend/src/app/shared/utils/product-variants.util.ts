import {
  Characteristic,
  ColorConfig,
  LineCharacteristic,
  OptionRef,
  Product,
} from '../../core/models';
import {
  ProductDiscountPricedProduct,
  productSalePrice,
} from './product-discount.util';

/** «Color» no es una característica de Ajustes: sus opciones son los colores (§31). */
export const COLOR_CHARACTERISTIC_ID = 'color';

export interface SaleCharacteristic {
  id: string;
  name: string;
  options: { id: string; label: string }[];
}

type VariantProduct = Pick<Product, 'characteristics'>;
type PricedProduct = Pick<
  Product,
  'price' | 'variantPrices' | 'supplyPricing'
>;

export function hasVariants(product: VariantProduct | null | undefined): boolean {
  return (product?.characteristics?.length ?? 0) > 0;
}

/**
 * Lo que se elige al vender, con sus opciones, en el orden de Ajustes (Color al
 * final, como en la lista). Las que «solo informan» no entran. Necesita el
 * catálogo de características ya cargado.
 */
export function saleCharacteristics(
  product: VariantProduct,
  catalog: readonly Characteristic[],
  colors: readonly ColorConfig[],
): SaleCharacteristic[] {
  const own = new Map(
    (product.characteristics ?? []).map((entry) => [
      entry.characteristicId,
      entry.optionIds,
    ]),
  );
  const result: SaleCharacteristic[] = catalog
    .filter((item) => item.chosenOnSale && own.has(item.id))
    .map((item) => ({
      id: item.id,
      name: item.name,
      options: item.options.filter((option) =>
        own.get(item.id)!.includes(option.id),
      ),
    }));
  const colorIds = own.get(COLOR_CHARACTERISTIC_ID);
  if (colorIds) {
    const known = colors.filter((color) => colorIds.includes(color.id));
    result.push({
      id: COLOR_CHARACTERISTIC_ID,
      name: 'Color',
      options: [
        ...known.map((color) => ({ id: color.id, label: color.name })),
        // Un color que ya no está en Ajustes no desaparece de la lista.
        ...colorIds
          .filter((id) => !known.some((color) => color.id === id))
          .map((id) => ({ id, label: id })),
      ],
    });
  }
  return result.filter((item) => item.options.length > 0);
}

/** Lo que cambian costo y precio por el insumo de lo elegido (§31). */
function supplyPricingFor(
  product: Pick<Product, 'supplyPricing'>,
  selection: readonly OptionRef[],
): { cost: number; price: number } {
  const entry = product.supplyPricing?.find(({ options }) =>
    options.every((option) =>
      selection.some(
        (ref) =>
          ref.characteristicId === option.characteristicId &&
          ref.optionId === option.optionId,
      ),
    ),
  );
  return { cost: entry?.cost ?? 0, price: entry?.price ?? 0 };
}

/** Costo unitario de lo elegido: cada talle usa su propio insumo (§31). */
export function variantUnitCost(
  product: Pick<Product, 'cost' | 'supplyPricing'>,
  selection: readonly OptionRef[] | undefined,
): number {
  const cost = Number(product.cost) || 0;
  return Math.max(0, cost + supplyPricingFor(product, selection ?? []).cost);
}

/**
 * Precio de LISTA de lo elegido (el descuento del producto se aplica aparte).
 * De las excepciones que coinciden gana la de más entradas y, si empatan, la
 * primera. Sin excepción, el general más la diferencia del insumo del talle.
 */
export function variantPrice(
  product: PricedProduct,
  selection: readonly OptionRef[],
): number {
  let best: { size: number; price: number } | null = null;
  for (const exception of product.variantPrices ?? []) {
    const matches =
      exception.options.length > 0 &&
      exception.options.every((entry) =>
        selection.some(
          (ref) =>
            ref.characteristicId === entry.characteristicId &&
            entry.optionIds.includes(ref.optionId),
        ),
      );
    if (matches && (!best || exception.options.length > best.size)) {
      best = { size: exception.options.length, price: exception.price };
    }
  }
  if (best) return best.price;
  if (!(Number(product.price) > 0)) return product.price;
  return Math.max(
    0,
    product.price + supplyPricingFor(product, selection).price,
  );
}

/** Precio de venta de lo elegido: lista de la opción − descuento del producto. */
export function variantSalePrice(
  product: PricedProduct & ProductDiscountPricedProduct,
  selection: readonly OptionRef[] | undefined,
): number {
  return productSalePrice({
    ...product,
    price: variantPrice(product, selection ?? []),
  });
}

/** Lo que se le manda al backend: sin nombre ni etiqueta (los pone él). */
export function selectionRefs(
  selection: readonly OptionRef[] | undefined,
): OptionRef[] | undefined {
  return selection?.length
    ? selection.map(({ characteristicId, optionId }) => ({
        characteristicId,
        optionId,
      }))
    : undefined;
}

/** Identidad de una elección: M y L son líneas distintas. */
export function selectionKey(
  selection: readonly OptionRef[] | undefined,
): string {
  return (selection ?? [])
    .map((ref) => `${ref.characteristicId}:${ref.optionId}`)
    .sort()
    .join('|');
}

/** «M · Negro» con las etiquetas guardadas, «Color» al final (§31). */
export function selectionText(item: {
  characteristics?: readonly LineCharacteristic[];
}): string {
  const isColor = (entry: LineCharacteristic) =>
    Number(entry.characteristicId === COLOR_CHARACTERISTIC_ID);
  return [...(item.characteristics ?? [])]
    .sort((a, b) => isColor(a) - isColor(b))
    .map((entry) => entry.label)
    .filter(Boolean)
    .join(' · ');
}

/** «Remera Messi · M · Negro»: con las etiquetas guardadas en la línea. */
export function lineDisplayName(item: {
  productName: string;
  characteristics?: readonly LineCharacteristic[];
}): string {
  return [item.productName, selectionText(item)].filter(Boolean).join(' · ');
}

/** El menor precio de lista entre el general y las excepciones. */
export function variantMinPrice(product: PricedProduct): number {
  return Math.min(
    Number(product.price) || 0,
    ...(product.variantPrices ?? []).map((item) => item.price),
    ...(product.supplyPricing ?? []).map((item) =>
      variantPrice(product, item.options),
    ),
  );
}

/** Hay precios distintos: se muestra «Desde $ X». */
export function hasPriceRange(product: PricedProduct): boolean {
  return (
    (product.variantPrices ?? []).some(
      (item) => item.price !== product.price,
    ) ||
    (product.supplyPricing ?? []).some(
      (item) => variantPrice(product, item.options) !== product.price,
    )
  );
}

/**
 * Disponible de lo elegido. Sin características que separen stock es el del
 * producto; si falta elegir alguna, suma todas las que coinciden.
 */
export function variantAvailable(
  product: Pick<
    Product,
    | 'characteristics'
    | 'variantStock'
    | 'variantAvailability'
    | 'stock'
    | 'stockOverview'
  >,
  selection: readonly OptionRef[],
): number {
  const separating = (product.characteristics ?? [])
    .filter((entry) => entry.separatesStock && entry.optionIds.length)
    .map((entry) => entry.characteristicId);
  if (!separating.length) {
    return product.stockOverview?.available ?? product.stock ?? 0;
  }
  const wanted = selection.filter((ref) =>
    separating.includes(ref.characteristicId),
  );
  const cells: { options: OptionRef[]; amount: number }[] =
    product.variantAvailability
      ? product.variantAvailability.map((cell) => ({
          options: cell.options,
          amount: cell.available,
        }))
      : (product.variantStock ?? []).map((cell) => ({
          options: cell.options,
          amount: cell.quantity,
        }));
  return cells
    .filter((cell) =>
      wanted.every((ref) =>
        cell.options.some(
          (option) =>
            option.characteristicId === ref.characteristicId &&
            option.optionId === ref.optionId,
        ),
      ),
    )
    .reduce((sum, cell) => sum + cell.amount, 0);
}

/** Nombres de lo que falta elegir (o quedó con una opción que no se vende). */
export function missingSelection(
  product: VariantProduct,
  selection: readonly OptionRef[],
  catalog: readonly Characteristic[],
): string[] {
  return saleCharacteristics(product, catalog, [])
    .filter((item) => !chosenOption(item, selection))
    .map((item) => item.name);
}

/**
 * La selección válida, completando las características de una sola opción.
 * Descarta lo que no corresponde al producto.
 */
export function autoSelection(
  product: VariantProduct,
  selection: readonly OptionRef[],
  catalog: readonly Characteristic[],
): OptionRef[] {
  return saleCharacteristics(product, catalog, []).flatMap((item) => {
    const optionId =
      chosenOption(item, selection) ??
      (item.options.length === 1 ? item.options[0].id : null);
    return optionId ? [{ characteristicId: item.id, optionId }] : [];
  });
}

/** «M · Negro», en el orden de Ajustes. */
export function selectionLabel(
  selection: readonly OptionRef[],
  catalog: readonly Characteristic[],
  colors: readonly ColorConfig[],
): string {
  const order = (id: string) => {
    const index = catalog.findIndex((item) => item.id === id);
    return index < 0 ? catalog.length : index;
  };
  return [...selection]
    .sort((a, b) => order(a.characteristicId) - order(b.characteristicId))
    .map((ref) => optionLabel(ref, catalog, colors))
    .filter(Boolean)
    .join(' · ');
}

export function optionLabel(
  ref: OptionRef,
  catalog: readonly Characteristic[],
  colors: readonly ColorConfig[],
): string {
  if (ref.characteristicId === COLOR_CHARACTERISTIC_ID) {
    return colors.find((color) => color.id === ref.optionId)?.name ?? '';
  }
  return (
    catalog
      .find((item) => item.id === ref.characteristicId)
      ?.options.find((option) => option.id === ref.optionId)?.label ?? ''
  );
}

function chosenOption(
  item: SaleCharacteristic,
  selection: readonly OptionRef[],
): string | null {
  const ref = selection.find((entry) => entry.characteristicId === item.id);
  return ref && item.options.some((option) => option.id === ref.optionId)
    ? ref.optionId
    : null;
}
