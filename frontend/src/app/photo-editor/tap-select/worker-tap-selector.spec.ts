import { createCanvas } from '../photo-files.util';
import { SamRequest, SamResponse } from './protocol';
import { SamWorker, WorkerTapSelector } from './worker-tap-selector';

/** No baja nada: responde lo que le diga el test. */
class FakeWorker implements SamWorker {
  onmessage: SamWorker['onmessage'] = null;
  onerror: SamWorker['onerror'] = null;
  requests: SamRequest[] = [];
  terminated = false;

  postMessage(message: SamRequest): void {
    this.requests.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  reply(data: SamResponse): void {
    this.onmessage!({ data } as MessageEvent<SamResponse>);
  }
}

describe('reconocer la pieza con worker', () => {
  let workers: FakeWorker[];
  let selector: WorkerTapSelector;
  let source: ImageBitmap;

  beforeEach(async () => {
    workers = [];
    selector = new WorkerTapSelector(() => {
      workers.push(new FakeWorker());
      return workers.at(-1)!;
    });
    selector.retain();
    source = await createImageBitmap(createCanvas({ width: 640, height: 320 }));
  });

  it('prepara cada foto una vez y traduce el punto al cuadro del modelo', async () => {
    const first = selector.prepare('a', source);
    expect(selector.prepare('a', source)).toBe(first);
    const [prepare] = workers[0].requests;
    expect(prepare).toEqual(jasmine.objectContaining({ width: 1024, height: 512 }));
    workers[0].reply({ id: prepare.id, type: 'ready' });
    await first;

    const chosen = selector.select('a', { x: 320, y: 160 });
    await Promise.resolve();
    await Promise.resolve();
    const tap = workers[0].requests[1];
    expect(tap).toEqual(jasmine.objectContaining({ type: 'tap', x: 512, y: 256 }));
    workers[0].reply({ id: tap.id, type: 'masks', data: new Float32Array(3), scores: [1, 0, 0] });
    expect((await chosen).scale).toBeCloseTo(0.4);
  });

  it('ante una falla cierra el worker y el reintento arranca de cero', async () => {
    const failed = selector.prepare('a', source);
    workers[0].reply({ id: workers[0].requests[0].id, type: 'error' });
    await expectAsync(failed).toBeRejected();
    expect(workers[0].terminated).toBeTrue();

    const again = selector.prepare('a', source);
    workers[1].reply({ id: workers[1].requests[0].id, type: 'ready' });
    await expectAsync(again).toBeResolved();
  });

  it('se libera al cerrar el último editor', async () => {
    const job = selector.prepare('a', source);
    selector.release();
    await expectAsync(job).toBeRejected();
    expect(workers[0].terminated).toBeTrue();
  });
});
