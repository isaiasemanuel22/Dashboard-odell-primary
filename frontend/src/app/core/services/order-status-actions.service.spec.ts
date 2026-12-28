import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { FormDialogService } from '../../modals/form-dialog.service';
import { Order, OrderStatus, PrintJob, PrintJobStatus, TaskKind } from '../models';
import { OrderStatusActionsService } from './order-status-actions.service';
import { OrdersService } from './orders.service';
import { PrintJobsService } from './print-jobs.service';
import { UserAccessService } from './user-access.service';

const order = { id: 'ord-1', status: OrderStatus.PENDIENTE, total: 0, items: [], payments: [] } as unknown as Order;
const task = (id: string, patch: Partial<PrintJob> = {}): PrintJob =>
  ({ id, productName: id, orderId: 'ord-1', status: PrintJobStatus.POR_HACER, taskKind: TaskKind.PRODUCTION, ...patch }) as PrintJob;
const badRequest = (message: string) =>
  throwError(() => new HttpErrorResponse({ status: 400, error: { message } }));

describe('OrderStatusActionsService', () => {
  let service: OrderStatusActionsService;
  let jobs: jasmine.SpyObj<PrintJobsService>;
  let orders: jasmine.SpyObj<OrdersService>;
  let dialogs: jasmine.SpyObj<FormDialogService>;
  let user: jasmine.SpyObj<UserAccessService>;

  beforeEach(() => {
    jobs = jasmine.createSpyObj('PrintJobsService', ['getPrintJobsByOrder', 'updatePrintJob', 'getSupplyShortages']);
    orders = jasmine.createSpyObj('OrdersService', ['deliverAll', 'updateOrderStatus']);
    dialogs = jasmine.createSpyObj('FormDialogService', ['openConfirm', 'openSupplyReplacement']);
    user = jasmine.createSpyObj('UserAccessService', ['peekCurrentUser']);
    user.peekCurrentUser.and.returnValue(null);
    dialogs.openConfirm.and.returnValue(of(true));
    jobs.updatePrintJob.and.returnValue(of<any>({ stockWarnings: [] }));
    orders.deliverAll.and.returnValue(of(order));
    orders.updateOrderStatus.and.returnValue(of(order));
    TestBed.configureTestingModule({
      providers: [
        { provide: PrintJobsService, useValue: jobs },
        { provide: OrdersService, useValue: orders },
        { provide: FormDialogService, useValue: dialogs },
        { provide: UserAccessService, useValue: user },
      ],
    });
    service = TestBed.inject(OrderStatusActionsService);
  });

  const moves = () =>
    jobs.updatePrintJob.calls.allArgs().map(([id, payload]) => `${id}:${payload.status}`);
  const titles = () => dialogs.openConfirm.calls.allArgs().map(([data]) => data.title);

  it('Empezar con una sola tarea la mueve sin preguntar', async () => {
    jobs.getPrintJobsByOrder.and.returnValue(of([task('a')]));
    expect(await service.run(order, 'empezar')).toBeTrue();
    expect(moves()).toEqual(['a:en_proceso']);
    expect(dialogs.openConfirm).not.toHaveBeenCalled();
  });

  it('Empezar deja «Preparar pedido» para el final', async () => {
    jobs.getPrintJobsByOrder.and.returnValue(
      of([task('prep', { taskKind: TaskKind.PREPARE_ORDER, status: PrintJobStatus.BLOQUEADO }), task('a')]),
    );
    await service.run(order, 'empezar');
    expect(moves()).toEqual(['a:en_proceso']);
  });

  it('Empezar pregunta antes de destrabar una tarea bloqueada a mano', async () => {
    dialogs.openConfirm.and.returnValue(of(false));
    jobs.getPrintJobsByOrder.and.returnValue(
      of([task('a', { status: PrintJobStatus.BLOQUEADO, blockedReason: 'Falta el logo' })]),
    );
    expect(await service.run(order, 'empezar')).toBeFalse();
    expect(jobs.updatePrintJob).not.toHaveBeenCalled();
  });

  it('Terminar confirma y termina la preparación después del resto', async () => {
    jobs.getPrintJobsByOrder.and.returnValue(
      of([
        task('prep', { taskKind: TaskKind.PREPARE_ORDER, status: PrintJobStatus.BLOQUEADO }),
        task('a', { status: PrintJobStatus.EN_PROCESO }),
        task('lista', { status: PrintJobStatus.TERMINADO }),
      ]),
    );
    expect(await service.run(order, 'terminar')).toBeTrue();
    expect(moves()).toEqual(['a:terminado', 'prep:en_proceso', 'prep:terminado']);
  });

  it('no mueve nada si no es administrador ni responsable', async () => {
    user.peekCurrentUser.and.returnValue({ isAdmin: false, firebaseUid: 'u1' } as never);
    jobs.getPrintJobsByOrder.and.returnValue(of<any>([task('a', { responsibleUserId: 'u2' })]));
    expect(await service.run(order, 'empezar')).toBeFalse();
    expect(jobs.updatePrintJob).not.toHaveBeenCalled();
    expect(titles()).toEqual(['No podés mover estas tareas']);
  });

  it('si faltan insumos ofrece el reemplazo y reintenta', async () => {
    jobs.getPrintJobsByOrder.and.returnValue(of([task('a')]));
    jobs.updatePrintJob.and.returnValues(
      badRequest('Los insumos requeridos todavía no están disponibles') as never,
      of<any>({}),
    );
    jobs.getSupplyShortages.and.returnValue(of<any>({ missing: [{}] }));
    dialogs.openSupplyReplacement.and.returnValue(of<any>([{ from: 'x', to: 'y' }]));
    expect(await service.run(order, 'empezar')).toBeTrue();
    expect(jobs.updatePrintJob.calls.mostRecent().args[1].supplyReplacements?.length).toBe(1);
  });

  it('si una tarea falla corta, dice hasta dónde llegó y pide recargar', async () => {
    jobs.getPrintJobsByOrder.and.returnValue(of([task('a'), task('b'), task('c')]));
    jobs.updatePrintJob.and.returnValues(of<any>({}), badRequest('Error X'));
    expect(await service.run(order, 'empezar')).toBeTrue();
    expect(moves().length).toBe(2);
    expect(dialogs.openConfirm.calls.mostRecent().args[0].message).toBe('Error X. Se movieron 1 de 3 tareas.');
  });

  it('muestra los avisos de stock', async () => {
    jobs.getPrintJobsByOrder.and.returnValue(of([task('a')]));
    jobs.updatePrintJob.and.returnValue(of<any>({ stockWarnings: ['PLA: hasta 0'] }));
    await service.run(order, 'terminar');
    expect(titles()).toContain('Aviso de stock');
  });

  it('Entregar, Cancelar y Reabrir confirman antes', async () => {
    jobs.getPrintJobsByOrder.and.returnValue(of([]));
    dialogs.openConfirm.and.returnValue(of(false));
    for (const action of ['entregar', 'cancelar', 'reabrir']) {
      expect(await service.run(order, action)).toBeFalse();
    }
    expect(orders.deliverAll).not.toHaveBeenCalled();
    expect(orders.updateOrderStatus).not.toHaveBeenCalled();
    dialogs.openConfirm.and.returnValue(of(true));
    await service.run(order, 'entregar');
    await service.run(order, 'cancelar');
    await service.run(order, 'reabrir');
    expect(orders.deliverAll).toHaveBeenCalledOnceWith('ord-1');
    expect(orders.updateOrderStatus.calls.allArgs()).toEqual([
      ['ord-1', OrderStatus.CANCELADO],
      ['ord-1', OrderStatus.PENDIENTE],
    ]);
  });
});
