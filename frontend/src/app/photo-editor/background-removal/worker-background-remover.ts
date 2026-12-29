import { Injectable } from '@angular/core';
import {
  BackgroundRemovalError,
  BackgroundRemovalProgress,
  BackgroundRemover,
} from '../background-remover';
import { createCanvas } from '../photo-files.util';
import { MODEL_SIDE, RemovalRequest, RemovalResponse } from './protocol';

/** Sin uso durante este tiempo se cierra el worker y libera memoria. */
export const IDLE_MS = 2 * 60 * 1000;

export const PREPARE_ERROR =
  'No se pudo preparar la herramienta. Revisá la conexión y probá de nuevo.';
export const EMPTY_ERROR =
  'No se encontró un producto en la foto. Probá con otra más nítida.';

/** Lo que se usa de un `Worker` (los tests ponen uno simulado). */
export interface RemovalWorker {
  onmessage: ((event: MessageEvent<RemovalResponse>) => void) | null;
  onerror: ((event: unknown) => void) | null;
  postMessage(message: RemovalRequest, transfer: Transferable[]): void;
  terminate(): void;
}

function defaultWorker(): RemovalWorker {
  return new Worker(new URL('./background-removal.worker', import.meta.url), {
    type: 'module',
  }) as RemovalWorker;
}

interface Pending {
  resolve: (alpha: Uint8ClampedArray) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: BackgroundRemovalProgress) => void;
}

@Injectable({
  providedIn: 'root',
  useFactory: () => new WorkerBackgroundRemover(),
})
export class WorkerBackgroundRemover extends BackgroundRemover {
  private worker: RemovalWorker | null = null;
  private readonly pending = new Map<number, Pending>();
  private nextId = 0;
  private users = 0;
  private idle?: ReturnType<typeof setTimeout>;

  constructor(private readonly createWorker: () => RemovalWorker = defaultWorker) {
    super();
  }

  override retain(): void {
    this.users++;
  }

  /** Al salir del último editor se cierra el worker. */
  override release(): void {
    this.users = Math.max(0, this.users - 1);
    if (!this.users) this.stop(new Error('cancelled'));
  }

  async remove(
    source: ImageBitmap,
    onProgress?: (progress: BackgroundRemovalProgress) => void,
  ): Promise<HTMLCanvasElement> {
    const small = createCanvas({ width: MODEL_SIDE, height: MODEL_SIDE });
    const smallCtx = small.getContext('2d', { willReadFrequently: true })!;
    smallCtx.drawImage(source, 0, 0, MODEL_SIDE, MODEL_SIDE);
    const { data } = smallCtx.getImageData(0, 0, MODEL_SIDE, MODEL_SIDE);
    // La copia al tamaño completo se hace ya: después la fuente puede cerrarse.
    const result = createCanvas(source);
    const ctx = result.getContext('2d')!;
    ctx.drawImage(source, 0, 0);

    const alpha = await this.run(data, onProgress);

    const mask = createCanvas({ width: MODEL_SIDE, height: MODEL_SIDE });
    const image = new ImageData(MODEL_SIDE, MODEL_SIDE);
    for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = alpha[i];
    mask.getContext('2d')!.putImageData(image, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(mask, 0, 0, result.width, result.height);
    ctx.globalCompositeOperation = 'source-over';
    return result;
  }

  private run(
    pixels: Uint8ClampedArray,
    onProgress?: (progress: BackgroundRemovalProgress) => void,
  ): Promise<Uint8ClampedArray> {
    return new Promise((resolve, reject) => {
      clearTimeout(this.idle);
      const id = ++this.nextId;
      try {
        this.worker ??= this.start();
        this.pending.set(id, { resolve, reject, onProgress });
        this.worker.postMessage({ id, pixels }, [pixels.buffer]);
      } catch {
        this.pending.delete(id);
        this.stop(new BackgroundRemovalError(PREPARE_ERROR, true));
        reject(new BackgroundRemovalError(PREPARE_ERROR, true));
      }
    });
  }

  private start(): RemovalWorker {
    const worker = this.createWorker();
    worker.onmessage = ({ data }) => this.receive(data);
    worker.onerror = () =>
      this.stop(new BackgroundRemovalError(PREPARE_ERROR, true));
    return worker;
  }

  private receive(message: RemovalResponse): void {
    const job = this.pending.get(message.id);
    if (!job) return;
    if (message.type === 'progress') {
      job.onProgress?.({ phase: message.phase, ratio: message.ratio });
      return;
    }
    this.pending.delete(message.id);
    if (message.type === 'done') {
      job.resolve(message.alpha);
    } else if (message.reason === 'empty') {
      job.reject(new BackgroundRemovalError(EMPTY_ERROR));
    } else {
      const error =
        message.reason === 'prepare'
          ? new BackgroundRemovalError(PREPARE_ERROR, true)
          : new Error('background removal failed');
      job.reject(error);
      // Después de una falla el motor puede quedar roto: se arranca de nuevo.
      this.stop(error);
      return;
    }
    this.scheduleIdle();
  }

  private scheduleIdle(): void {
    clearTimeout(this.idle);
    if (this.pending.size) return;
    this.idle = setTimeout(() => this.stop(new Error('idle')), IDLE_MS);
  }

  /** Cierra el worker y corta lo que estuviera esperando. */
  private stop(reason: Error): void {
    clearTimeout(this.idle);
    this.worker?.terminate();
    this.worker = null;
    const jobs = [...this.pending.values()];
    this.pending.clear();
    for (const job of jobs) job.reject(reason);
  }
}
