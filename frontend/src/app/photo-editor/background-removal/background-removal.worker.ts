/// <reference lib="webworker" />
/** Corre el modelo fuera de la pantalla principal para no congelarla. */
import * as ort from 'onnxruntime-web/wasm';
import { cleanMask } from './mask.util';
import { MODEL_BYTES, MODEL_PATH, loadModel } from './model-download';
import { MODEL_SIDE, RemovalRequest, RemovalResponse } from './protocol';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('/ort/1.31.1/', self.location.origin).href;

let session: ort.InferenceSession | null = null;
let queue: Promise<void> = Promise.resolve();

addEventListener('message', ({ data }: MessageEvent<RemovalRequest>) => {
  // De a una: el modelo no admite dos corridas a la vez.
  queue = queue.then(() => handle(data));
});

function send(message: RemovalResponse, transfer: Transferable[] = []): void {
  postMessage(message, transfer);
}

async function handle({ id, pixels }: RemovalRequest): Promise<void> {
  let reason: 'prepare' | 'process' = 'prepare';
  try {
    session ??= await createSession((ratio) =>
      send({ id, type: 'progress', phase: 'download', ratio }),
    );
    reason = 'process';
    send({ id, type: 'progress', phase: 'process' });
    const { alpha, empty } = cleanMask(await infer(session, pixels), MODEL_SIDE, MODEL_SIDE);
    if (empty) send({ id, type: 'error', reason: 'empty' });
    else send({ id, type: 'done', alpha }, [alpha.buffer]);
  } catch (error) {
    console.error(error);
    send({ id, type: 'error', reason });
  }
}

async function createSession(
  onProgress: (ratio: number) => void,
): Promise<ort.InferenceSession> {
  const model = await loadModel({
    url: new URL(MODEL_PATH, self.location.origin).href,
    bytes: MODEL_BYTES,
    fetchFn: (url) => fetch(url),
    cacheStorage: typeof caches === 'undefined' ? undefined : caches,
    onProgress,
  });
  return ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
}

async function infer(
  model: ort.InferenceSession,
  pixels: Uint8ClampedArray,
): Promise<Float32Array> {
  const area = MODEL_SIDE * MODEL_SIDE;
  const input = new Float32Array(3 * area);
  for (let i = 0; i < area; i++) {
    for (let channel = 0; channel < 3; channel++) {
      input[channel * area + i] = (pixels[i * 4 + channel] - 128) / 256;
    }
  }
  const output = await model.run({
    [model.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, MODEL_SIDE, MODEL_SIDE]),
  });
  return output[model.outputNames[0]].data as Float32Array;
}
