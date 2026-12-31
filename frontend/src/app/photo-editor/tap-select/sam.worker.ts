/// <reference lib="webworker" />
/** SlimSAM fuera de la pantalla principal: mira la foto una vez y responde toques. */
import * as ort from 'onnxruntime-web/wasm';
import { loadModel } from '../background-removal/model-download';
import {
  SAM_CACHE,
  SAM_MODELS,
  SAM_SIDE,
  SamRequest,
  SamResponse,
} from './protocol';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('/ort/1.31.1/', self.location.origin).href;

/** Media y desvío con los que se entrenó SAM. */
const MEAN = [123.675, 116.28, 103.53];
const STD = [58.395, 57.12, 57.375];

interface Sessions {
  encoder: ort.InferenceSession;
  decoder: ort.InferenceSession;
}

let sessions: Sessions | null = null;
const embeddings = new Map<string, ort.InferenceSession.OnnxValueMapType>();
let queue: Promise<void> = Promise.resolve();

addEventListener('message', ({ data }: MessageEvent<SamRequest>) => {
  queue = queue.then(() => handle(data));
});

function send(message: SamResponse, transfer: Transferable[] = []): void {
  postMessage(message, transfer);
}

async function handle(request: SamRequest): Promise<void> {
  const { id, key } = request;
  try {
    if (request.type === 'prepare') {
      sessions ??= await createSessions((ratio) =>
        send({ id, type: 'progress', ratio }),
      );
      embeddings.set(key, await encode(sessions.encoder, request));
      send({ id, type: 'ready' });
      return;
    }
    const embedding = embeddings.get(key);
    if (!sessions || !embedding) throw new Error('photo not prepared');
    const output = await sessions.decoder.run({
      ...embedding,
      input_points: new ort.Tensor(
        'float32',
        Float32Array.from([request.x, request.y]),
        [1, 1, 1, 2],
      ),
      input_labels: new ort.Tensor('int64', BigInt64Array.from([1n]), [1, 1, 1]),
    });
    const data = Float32Array.from(output['pred_masks'].data as Float32Array);
    const scores = Array.from(output['iou_scores'].data as Float32Array);
    send({ id, type: 'masks', data, scores }, [data.buffer]);
  } catch (error) {
    console.error(error);
    send({ id, type: 'error' });
  }
}

async function createSessions(
  onProgress: (ratio: number) => void,
): Promise<Sessions> {
  const total = SAM_MODELS.encoder.bytes + SAM_MODELS.decoder.bytes;
  let done = 0;
  const create = async ({ path, bytes }: { path: string; bytes: number }) => {
    const model = await loadModel({
      url: new URL(path, self.location.origin).href,
      bytes,
      fetchFn: (url) => fetch(url),
      cacheStorage: typeof caches === 'undefined' ? undefined : caches,
      cacheName: SAM_CACHE,
      onProgress: (ratio) => onProgress((done + ratio * bytes) / total),
    });
    done += bytes;
    return ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  };
  return {
    encoder: await create(SAM_MODELS.encoder),
    decoder: await create(SAM_MODELS.decoder),
  };
}

function encode(
  encoder: ort.InferenceSession,
  { pixels, width, height }: Extract<SamRequest, { type: 'prepare' }>,
): Promise<ort.InferenceSession.OnnxValueMapType> {
  const area = SAM_SIDE * SAM_SIDE;
  const input = new Float32Array(3 * area);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = y * SAM_SIDE + x;
      for (let c = 0; c < 3; c++) {
        input[c * area + at] = (pixels[at * 4 + c] - MEAN[c]) / STD[c];
      }
    }
  }
  return encoder.run({
    pixel_values: new ort.Tensor('float32', input, [1, 3, SAM_SIDE, SAM_SIDE]),
  });
}
