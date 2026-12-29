import { ProductType, ServiceType, TaskType } from '../common/enums';
import { lineDisplayName } from '../products/product-variants.util';
import { OrderItem, Product, Product3D } from '../common/interfaces';
import {
  designPrintMachineLabel,
  designPrintTaskName,
  isDesignPrintConfigured,
} from '../orders/design-print.util';

export function productionTaskName(item: OrderItem, quantity?: number): string {
  if (isDesignPrintConfigured(item)) {
    return designPrintTaskName({
      ...item,
      productionRequiredQuantity: quantity ?? item.productionRequiredQuantity,
    });
  }
  const qty = quantity ?? item.productionRequiredQuantity ?? item.quantity;
  return `Hacer ${qty} ${lineDisplayName(item)}`;
}

export function calcTaskPriority(dueDate: string): number {
  const days =
    (new Date(dueDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  if (days <= 3) return 3;
  if (days <= 7) return 2;
  return 1;
}

/** Prioridad efectiva: override manual («alta» = 3) o cálculo por fecha. */
export function effectiveTaskPriority(
  dueDate: string,
  priorityOverride?: number | null,
): number {
  return priorityOverride ?? calcTaskPriority(dueDate);
}

/** `alta` fija override 3; `normal` limpia el override (vuelve a la calculada). */
export function priorityOverrideFromDto(
  priority: 'alta' | 'normal' | undefined,
): number | null | undefined {
  if (priority === undefined) return undefined;
  if (priority === 'alta') return 3;
  return null;
}

export function defaultTaskMachine(
  item: OrderItem,
  taskType: TaskType = TaskType.SERVICE,
  products: Product[] = [],
): string {
  if (taskType === TaskType.PRODUCTION && isDesignPrintConfigured(item)) {
    return designPrintMachineLabel(item.printPaperType);
  }

  if (item.serviceType === ServiceType.MODELADO) {
    return 'Modelado 3D';
  }
  if (item.serviceType === ServiceType.DISENO_GRAFICO) {
    return 'Diseño gráfico';
  }

  if (item.serviceType === ServiceType.IMPRESION_3D) {
    if (item.productId) {
      const product = products.find((p) => p.id === item.productId);
      if (product?.type === ProductType.RESINA) return 'Impresora resina';
    }
    return 'Impresora FDM';
  }

  return 'Estampado';
}

export function estimateTaskHours(
  item: OrderItem,
  taskType: TaskType = TaskType.SERVICE,
  products: Product[] = [],
): number {
  if (taskType === TaskType.PRODUCTION && isDesignPrintConfigured(item)) {
    return Math.max(1, item.quantity);
  }

  // Diseño y modelado: el tiempo de la tarea es el cotizado, sin redondear.
  if (
    (item.serviceType === ServiceType.DISENO_GRAFICO ||
      item.serviceType === ServiceType.MODELADO) &&
    Number(item.budgetedHours) > 0
  ) {
    return Number(item.budgetedHours);
  }

  if (item.printTimeHours) {
    return Math.max(1, Math.ceil(Number(item.printTimeHours) * item.quantity));
  }

  if (item.productId) {
    const product = products.find((p) => p.id === item.productId);
    if (product) {
      const product3d = product as Product3D;
      if (product3d.printTimeHours) {
        return Math.max(1, Math.ceil(product3d.printTimeHours * item.quantity));
      }
      if (product.assemblyTimeHours) {
        return Math.max(
          1,
          Math.ceil(product.assemblyTimeHours * item.quantity),
        );
      }
    }
  }

  switch (item.serviceType) {
    case ServiceType.DISENO_GRAFICO:
      return 4;
    case ServiceType.MODELADO:
      return 6;
    case ServiceType.IMPRESION_3D:
      return 6;
    case ServiceType.ESTAMPADO:
      return Math.max(1, item.quantity);
    default:
      return 2;
  }
}
