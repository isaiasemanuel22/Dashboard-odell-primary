/** Las cuentas pesadas sobre los píxeles (rellenar y agrandar), en un worker. */
import type { InpaintInput } from './inpaint.util';
import type { PixelRequest, PixelResponse, ResampleInput } from './protocol';

export const PIXELS_ERROR = 'No se pudo procesar la foto. Probá de nuevo.';

export class PhotoPixels {
  private worker: Worker | null = null;
  private readonly pending = new Map<number, (data: Uint8ClampedArray | null) => void>();
  private next = 0;

  inpaint(input: InpaintInput): Promise<Uint8ClampedArray> {
    return this.ask({ kind: 'inpaint', id: ++this.next, ...input });
  }

  resample(input: ResampleInput): Promise<Uint8ClampedArray> {
    return this.ask({ kind: 'resample', id: ++this.next, ...input });
  }

  /** Suelta el worker; lo pendiente falla. */
  release(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const done of this.pending.values()) done(null);
    this.pending.clear();
  }

  private ask(request: PixelRequest): Promise<Uint8ClampedArray> {
    return new Promise((resolve, reject) => {
      this.pending.set(request.id, (data) =>
        data ? resolve(data) : reject(new Error(PIXELS_ERROR)),
      );
      this.start().postMessage(request, [request.data.buffer as ArrayBuffer]);
    });
  }

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./pixels.worker', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<PixelResponse>) => {
      this.pending.get(data.id)?.(data.data);
      this.pending.delete(data.id);
    };
    // Con el worker caído se arma otro en el próximo pedido.
    worker.onerror = () => this.release();
    this.worker = worker;
    return worker;
  }
}
