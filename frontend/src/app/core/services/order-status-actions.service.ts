import type { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FormDialogService } from '../../modals/form-dialog.service';
import { extractApiErrorMessage } from '../../shared/utils/api-error';
import { canMovePrintJob } from '../../shared/utils/can-move-print-job.util';
import { PRINT_JOB_STATUS_LABELS } from '../../shared/constants/labels';
import {
  cancelOrderConfirmMessage,
  deliverAllConfirmMessage,
  isOpenTask,
} from '../../shared/utils/order.helpers';
import type { OrderStatusAction } from '../../shared/utils/status-options.util';
import {
  Order,
  OrderStatus,
  PrintJob,
  PrintJobStatus,
  SupplyReplacementChoice,
  TaskKind,
} from '../models';
import { OrdersService } from './orders.service';
import { PrintJobsService } from './print-jobs.service';
import { UserAccessService } from './user-access.service';

const BLOCKED_BY_SUPPLIES = 'Insumos insuficientes';
const SUPPLIES_MISSING_ERROR = 'insumos requeridos todavía no están disponibles';

/**
 * Cambia el estado de un pedido desde su etiqueta. Empezar y Terminar mueven
 * las tareas por la misma API que la Cola de trabajo: el estado del pedido lo
 * sigue calculando el servidor (§13).
 */
@Injectable({ providedIn: 'root' })
export class OrderStatusActionsService {
  private readonly orders = inject(OrdersService);
  private readonly printJobs = inject(PrintJobsService);
  private readonly dialogs = inject(FormDialogService);
  private readonly userAccess = inject(UserAccessService);
  private running = false;

  /** `true` si algo cambió y hay que recargar el pedido. */
  async run(order: Order, action: string): Promise<boolean> {
    if (this.running) return false;
    this.running = true;
    try {
      switch (action as OrderStatusAction) {
        case 'empezar':
          return await this.start(order);
        case 'terminar':
          return await this.finish(order);
        case 'entregar':
          return await this.deliver(order);
        case 'cancelar':
          return await this.cancel(order);
        case 'reabrir':
          return await this.reopen(order);
        default:
          return false;
      }
    } catch (error) {
      await this.alert(
        'No se pudo cambiar el estado',
        extractApiErrorMessage(error as HttpErrorResponse, 'No se pudo cambiar el estado del pedido'),
      );
      return false;
    } finally {
      this.running = false;
    }
  }

  private async start(order: Order): Promise<boolean> {
    const pending = (await this.openTasks(order)).filter(
      (task) =>
        task.status === PrintJobStatus.POR_HACER ||
        task.status === PrintJobStatus.BLOQUEADO,
    );
    // «Preparar pedido» se empieza cuando ya no queda nada por producir.
    const work = pending.filter((task) => !isPrepare(task));
    const tasks = work.length ? work : pending;
    if (!tasks.length) {
      await this.alert(
        'No hay tareas para empezar',
        'Este pedido no tiene tareas pendientes en la Cola de trabajo.',
      );
      return false;
    }
    const waiting = tasks.find((task) => task.prepareReadiness?.canStart === false);
    if (waiting) {
      await this.alert(
        'Todavía no se puede empezar',
        waiting.prepareReadiness?.waitingReason ?? 'Esperando producción',
      );
      return false;
    }
    if (!(await this.canMoveAll(tasks))) return false;
    if (tasks.length > 1 || tasks.some(isBlockedByHand)) {
      const confirmed = await this.confirm({
        title: 'Empezar pedido',
        message: `Se ponen en progreso las tareas del pedido ${order.id}:`,
        lines: tasks.map(taskLine),
        confirmLabel: 'Empezar',
      });
      if (!confirmed) return false;
    }
    return this.moveTasks(tasks, PrintJobStatus.EN_PROCESO);
  }

  private async finish(order: Order): Promise<boolean> {
    const open = await this.openTasks(order);
    if (!open.length) {
      await this.alert(
        'No hay tareas para terminar',
        'Este pedido no tiene tareas abiertas en la Cola de trabajo.',
      );
      return false;
    }
    if (!(await this.canMoveAll(open))) return false;
    const confirmed = await this.confirm({
      title: 'Terminar pedido',
      message: `Se dan por terminadas las tareas del pedido ${order.id} y se descuentan los insumos que usan:`,
      lines: open.map(taskLine),
      confirmLabel: 'Terminar',
    });
    if (!confirmed) return false;
    // «Preparar pedido» solo se puede terminar cuando el resto ya terminó.
    return this.moveTasks(
      [...open.filter((task) => !isPrepare(task)), ...open.filter(isPrepare)],
      PrintJobStatus.TERMINADO,
    );
  }

  private async deliver(order: Order): Promise<boolean> {
    const hasOpenTasks = (await this.openTasks(order)).length > 0;
    const confirmed = await this.confirm({
      title: '¿Marcar todo como entregado?',
      message: deliverAllConfirmMessage(order, hasOpenTasks),
      confirmLabel: 'Marcar todo entregado',
    });
    if (!confirmed) return false;
    await firstValueFrom(this.orders.deliverAll(order.id));
    return true;
  }

  private async cancel(order: Order): Promise<boolean> {
    const confirmed = await this.confirm({
      title: 'Cancelar pedido',
      message: cancelOrderConfirmMessage(order),
      confirmLabel: 'Cancelar pedido',
      cancelLabel: 'Volver',
      confirmVariant: 'delete',
    });
    if (!confirmed) return false;
    await firstValueFrom(
      this.orders.updateOrderStatus(order.id, OrderStatus.CANCELADO),
    );
    return true;
  }

  private async reopen(order: Order): Promise<boolean> {
    const confirmed = await this.confirm({
      title: 'Reabrir pedido',
      message: `El pedido ${order.id} vuelve a estar abierto y sus tareas canceladas vuelven a pendiente.`,
      confirmLabel: 'Reabrir pedido',
    });
    if (!confirmed) return false;
    await firstValueFrom(
      this.orders.updateOrderStatus(order.id, OrderStatus.PENDIENTE),
    );
    return true;
  }

  private async openTasks(order: Order): Promise<PrintJob[]> {
    const tasks = await firstValueFrom(
      this.printJobs.getPrintJobsByOrder(order.id),
    );
    return tasks.filter(isOpenTask);
  }

  /** De a una y en orden; si una falla, corta y avisa hasta dónde llegó. */
  private async moveTasks(
    tasks: PrintJob[],
    status: PrintJobStatus,
  ): Promise<boolean> {
    const warnings: string[] = [];
    let moved = 0;
    for (const task of tasks) {
      try {
        // Empezar la preparación es lo que reserva el stock del pedido.
        if (
          isPrepare(task) &&
          status === PrintJobStatus.TERMINADO &&
          task.status !== PrintJobStatus.EN_PROCESO
        ) {
          await this.moveTask(task, PrintJobStatus.EN_PROCESO);
        }
        const result = await this.moveTask(task, status);
        if (!result) break;
        warnings.push(...result.warnings);
        moved++;
      } catch (error) {
        const progress =
          tasks.length > 1 ? ` Se movieron ${moved} de ${tasks.length} tareas.` : '';
        await this.alert(
          `No se pudo mover «${task.productName}»`,
          `${extractApiErrorMessage(error as HttpErrorResponse, 'No se pudo mover la tarea')}.${progress}`.replace('..', '.'),
        );
        // Pudo quedar a mitad de camino: que la pantalla se actualice igual.
        return true;
      }
    }
    if (warnings.length) {
      await this.alert('Aviso de stock', warnings.join('\n'));
    }
    return moved > 0;
  }

  /** `null` si faltan insumos y no se eligió reemplazo. */
  private async moveTask(
    task: PrintJob,
    status: PrintJobStatus,
    supplyReplacements?: SupplyReplacementChoice[],
  ): Promise<{ warnings: string[] } | null> {
    try {
      const result = await firstValueFrom(
        this.printJobs.updatePrintJob(task.id, {
          status,
          active: true,
          ...(supplyReplacements ? { supplyReplacements } : {}),
        }),
      );
      return { warnings: result.stockWarnings ?? [] };
    } catch (error) {
      const missingSupplies = extractApiErrorMessage(error as HttpErrorResponse, '').includes(
        SUPPLIES_MISSING_ERROR,
      );
      if (supplyReplacements || !missingSupplies) throw error;
      const report = await firstValueFrom(
        this.printJobs.getSupplyShortages(task.id),
      );
      if (!report.missing.length) throw error;
      const choices = await firstValueFrom(
        this.dialogs.openSupplyReplacement(report),
        { defaultValue: undefined },
      );
      return choices?.length ? this.moveTask(task, status, choices) : null;
    }
  }

  /** Misma regla que la cola: administrador o responsable de cada tarea (§12.2). */
  private async canMoveAll(tasks: PrintJob[]): Promise<boolean> {
    const profile = this.userAccess.peekCurrentUser();
    // Sin perfil cargado decide el servidor.
    const denied = profile
      ? tasks.filter((task) => !canMovePrintJob(task, profile))
      : [];
    if (!denied.length) return true;
    await this.alert(
      'No podés mover estas tareas',
      `Solo un administrador o el responsable de la tarea puede moverla: ${denied
        .map((task) => task.productName)
        .join(', ')}.`,
    );
    return false;
  }

  private confirm(
    data: Parameters<FormDialogService['openConfirm']>[0],
  ): Promise<boolean> {
    return firstValueFrom(this.dialogs.openConfirm(data), {
      defaultValue: false,
    });
  }

  private alert(title: string, message: string): Promise<boolean> {
    return this.confirm({
      title,
      message,
      confirmLabel: 'Entendido',
      alertOnly: true,
    });
  }
}

function isPrepare(task: PrintJob): boolean {
  return task.taskKind === TaskKind.PREPARE_ORDER;
}

/** Alguien la bloqueó con un motivo propio: no se destraba sin avisar. */
function isBlockedByHand(task: PrintJob): boolean {
  return (
    task.status === PrintJobStatus.BLOQUEADO &&
    !isPrepare(task) &&
    task.blockedReason !== BLOCKED_BY_SUPPLIES
  );
}

function taskLine(task: PrintJob): { label: string; value: string } {
  const label =
    task.status === PrintJobStatus.BLOQUEADO && task.blockedReason && !isPrepare(task)
      ? `${task.productName} — ${task.blockedReason}`
      : task.productName;
  return { label, value: PRINT_JOB_STATUS_LABELS[task.status] };
}
