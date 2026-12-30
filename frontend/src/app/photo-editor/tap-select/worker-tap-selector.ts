import { Injectable } from '@angular/core';
import type { Point } from '../photo-corrections.util';
import { createCanvas } from '../photo-files.util';
import { SAM_MASK_SIDE, SAM_SIDE, SamRequest, SamResponse } from './protocol';
import { TapMasks, TapSelector } from './tap-selector';

/** Lo que se usa de un `Worker` (los tests ponen uno simulado). */
export interface SamWorker {
  onmessage: ((event: MessageEvent<SamResponse>) => void) | null;
  onerror: ((event: unknown) => void) | null;
  postMessage(message: SamRequest, transfer: Transferable[]): void;
  terminate(): void;
}

function defaultWorker(): SamWorker {
  return new Worker(new URL('./sam.worker', import.meta.url), {
    type: 'module',
  }) as SamWorker;
}

interface Pending {
  resolve: (message: SamResponse) => void;
  reject: (error: Error) => void;
  onProgress?: (ratio: number) => void;
}

interface Prepared {
  ready: Promise<void>;
  /** Celdas de máscara por píxel de la foto. */
  scale: number;
  onProgress?: (ratio: number) => void;
}

@Injectable({
  providedIn: 'root',
  useFactory: () => new WorkerTapSelector(),
})
export class WorkerTapSelector extends TapSelector {
  private worker: SamWorker | null = null;
  private readonly pending = new Map<number, Pending>();
  private readonly photos = new Map<string, Prepared>();
  private nextId = 0;
  private users = 0;

  constructor(private readonly createWorker: () => SamWorker = defaultWorker) {
    super();
  }

  override retain(): void {
    this.users++;
  }

  /** Al salir del último editor se cierra el worker y se olvidan las fotos. */
  override release(): void {
    this.users = Math.max(0, this.users - 1);
    if (!this.users) this.stop(new Error('cancelled'));
  }

  prepare(
    key: string,
    source: ImageBitmap,
    onProgress?: (ratio: number) => void,
  ): Promise<void> {
    const known = this.photos.get(key);
    if (known) {
      known.onProgress = onProgress;
      return known.ready;
    }
    const k = SAM_SIDE / Math.max(source.width, source.height);
    const width = Math.round(source.width * k);
    const height = Math.round(source.height * k);
    const canvas = createCanvas({ width: SAM_SIDE, height: SAM_SIDE });
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(source, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, SAM_SIDE, SAM_SIDE).data;

    const entry: Prepared = {
      ready: Promise.resolve(),
      scale: (k * SAM_MASK_SIDE) / SAM_SIDE,
      onProgress,
    };
    this.photos.set(key, entry);
    entry.ready = this.run(
      (id) => ({ type: 'prepare', id, key, pixels, width, height }),
      [pixels.buffer],
      (ratio) => entry.onProgress?.(ratio),
    ).then(() => undefined);
    return entry.ready;
  }

  async select(key: string, point: Point): Promise<TapMasks> {
    const entry = this.photos.get(key);
    if (!entry) throw new Error('photo not prepared');
    await entry.ready;
    const k = (entry.scale * SAM_SIDE) / SAM_MASK_SIDE;
    const reply = await this.run((id) => ({
      type: 'tap',
      id,
      key,
      x: point.x * k,
      y: point.y * k,
    }));
    if (reply.type !== 'masks') throw new Error('unexpected reply');
    return {
      data: reply.data,
      scores: reply.scores,
      side: SAM_MASK_SIDE,
      scale: entry.scale,
    };
  }

  private run(
    request: (id: number) => SamRequest,
    transfer: Transferable[] = [],
    onProgress?: (ratio: number) => void,
  ): Promise<SamResponse> {
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      try {
        this.worker ??= this.start();
        this.pending.set(id, { resolve, reject, onProgress });
        this.worker.postMessage(request(id), transfer);
      } catch (error) {
        this.pending.delete(id);
        this.stop(error as Error);
        reject(error);
      }
    });
  }

  private start(): SamWorker {
    const worker = this.createWorker();
    worker.onmessage = ({ data }) => this.receive(data);
    worker.onerror = () => this.stop(new Error('worker failed'));
    return worker;
  }

  private receive(message: SamResponse): void {
    const job = this.pending.get(message.id);
    if (!job) return;
    if (message.type === 'progress') {
      job.onProgress?.(message.ratio);
    } else if (message.type === 'error') {
      // El motor puede quedar roto: el próximo intento arranca de cero.
      this.stop(new Error('selection failed'));
    } else {
      this.pending.delete(message.id);
      job.resolve(message);
    }
  }

  private stop(reason: Error): void {
    this.worker?.terminate();
    this.worker = null;
    this.photos.clear();
    const jobs = [...this.pending.values()];
    this.pending.clear();
    for (const job of jobs) job.reject(reason);
  }
}
