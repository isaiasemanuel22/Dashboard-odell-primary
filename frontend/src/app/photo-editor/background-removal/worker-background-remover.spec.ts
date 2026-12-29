import { createCanvas } from '../photo-files.util';
import { BackgroundRemovalError } from '../background-remover';
import { MODEL_SIDE, RemovalRequest, RemovalResponse } from './protocol';
import {
  EMPTY_ERROR,
  IDLE_MS,
  PREPARE_ERROR,
  RemovalWorker,
  WorkerBackgroundRemover,
} from './worker-background-remover';

/** No baja nada: responde lo que le diga el test. */
class FakeWorker implements RemovalWorker {
  onmessage: RemovalWorker['onmessage'] = null;
  onerror: RemovalWorker['onerror'] = null;
  requests: RemovalRequest[] = [];
  terminated = false;

  postMessage(message: RemovalRequest): void {
    this.requests.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  reply(data: RemovalResponse): void {
    this.onmessage!({ data } as MessageEvent<RemovalResponse>);
  }

  /** Deja opaca la mitad izquierda. */
  finish(index = 0): void {
    const alpha = new Uint8ClampedArray(MODEL_SIDE * MODEL_SIDE);
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = i % MODEL_SIDE < MODEL_SIDE / 2 ? 255 : 0;
    }
    this.reply({ id: this.requests[index].id, type: 'done', alpha });
  }
}

describe('quitar fondo con worker', () => {
  let workers: FakeWorker[];
  let remover: WorkerBackgroundRemover;
  let source: ImageBitmap;

  beforeEach(async () => {
    workers = [];
    remover = new WorkerBackgroundRemover(() => {
      workers.push(new FakeWorker());
      return workers.at(-1)!;
    });
    remover.retain();
    const canvas = createCanvas({ width: 60, height: 30 });
    canvas.getContext('2d')!.fillRect(0, 0, 60, 30);
    source = await createImageBitmap(canvas);
  });

  it('crea el worker recién al usarlo, lo reutiliza y respeta el tamaño', async () => {
    expect(workers.length).toBe(0);
    const phases: string[] = [];
    const first = remover.remove(source, (p) => phases.push(p.phase));
    workers[0].reply({ id: workers[0].requests[0].id, type: 'progress', phase: 'download', ratio: 0.5 });
    workers[0].finish();
    const result = await first;
    expect([result.width, result.height]).toEqual([60, 30]);
    const ctx = result.getContext('2d')!;
    expect(ctx.getImageData(5, 15, 1, 1).data[3]).toBe(255);
    expect(ctx.getImageData(55, 15, 1, 1).data[3]).toBe(0);
    expect(phases).toEqual(['download']);

    const second = remover.remove(source);
    workers[0].finish(1);
    await second;
    expect(workers.length).toBe(1);
    remover.release();
    expect(workers[0].terminated).toBeTrue();
  });

  it('al cerrar el editor no deja promesas colgadas', async () => {
    const job = remover.remove(source);
    remover.release();
    await expectAsync(job).toBeRejected();
    expect(workers[0].terminated).toBeTrue();
  });

  it('se cierra tras dos minutos sin uso', async () => {
    jasmine.clock().install();
    try {
      const job = remover.remove(source);
      workers[0].finish();
      await job;
      jasmine.clock().tick(IDLE_MS - 1);
      expect(workers[0].terminated).toBeFalse();
      jasmine.clock().tick(1);
      expect(workers[0].terminated).toBeTrue();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('traduce los errores y arranca de nuevo tras una falla', async () => {
    const empty = remover.remove(source);
    workers[0].reply({ id: workers[0].requests[0].id, type: 'error', reason: 'empty' });
    await expectAsync(empty).toBeRejectedWith(new BackgroundRemovalError(EMPTY_ERROR));

    const offline = remover.remove(source);
    workers[0].reply({ id: workers[0].requests[1].id, type: 'error', reason: 'prepare' });
    await expectAsync(offline).toBeRejectedWithError(BackgroundRemovalError, PREPARE_ERROR);
    expect(workers[0].terminated).toBeTrue();

    const crashed = remover.remove(source);
    workers[1].onerror!(new Event('error'));
    await expectAsync(crashed).toBeRejectedWithError(BackgroundRemovalError, PREPARE_ERROR);
  });
});
