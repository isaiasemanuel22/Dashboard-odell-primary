import { loadModel, ModelSource } from './model-download';

/** Cache en memoria con lo que usa `loadModel`. */
function fakeStorage(entries = new Map<string, Uint8Array>()): CacheStorage {
  const cache = {
    match: async (url: string) =>
      entries.has(url) ? new Response(entries.get(url)!) : undefined,
    put: async (url: string, response: Response) => {
      entries.set(url, new Uint8Array(await response.arrayBuffer()));
    },
    delete: async (url: string) => entries.delete(url),
  };
  return { open: async () => cache } as unknown as CacheStorage;
}

describe('descarga del modelo', () => {
  let calls = 0;
  const source = (patch: Partial<ModelSource> = {}): ModelSource => ({
    url: 'http://x/modelo.onnx',
    bytes: 4,
    fetchFn: async () => {
      calls++;
      return new Response(new Uint8Array([1, 2, 3, 4]));
    },
    ...patch,
  });

  beforeEach(() => (calls = 0));

  it('baja una vez, informa el avance y después usa la copia', async () => {
    const storage = fakeStorage();
    const ratios: number[] = [];
    const onProgress = (ratio: number) => ratios.push(ratio);
    const first = await loadModel(source({ cacheStorage: storage, onProgress }));
    expect(Array.from(first)).toEqual([1, 2, 3, 4]);
    expect(ratios.at(-1)).toBe(1);

    ratios.length = 0;
    await loadModel(source({ cacheStorage: storage, onProgress }));
    expect(calls).toBe(1);
    expect(ratios).toEqual([]);
  });

  it('no usa ni guarda un archivo de otro tamaño', async () => {
    const entries = new Map<string, Uint8Array>();
    const cacheStorage = fakeStorage(entries);
    for (const body of ['<!doctype html>', 'ab']) {
      const fetchFn = async () => new Response(body);
      await expectAsync(loadModel(source({ fetchFn, cacheStorage }))).toBeRejected();
    }
    expect(entries.size).toBe(0);
  });

  it('descarta una copia guardada incompleta', async () => {
    const entries = new Map([['http://x/modelo.onnx', new Uint8Array(2)]]);
    const bytes = await loadModel(source({ cacheStorage: fakeStorage(entries) }));
    expect(bytes.length).toBe(4);
    expect(calls).toBe(1);
  });

  it('sigue sin Cache API o si falla', async () => {
    const broken = { open: async () => Promise.reject(new Error('no')) };
    await loadModel(source());
    const bytes = await loadModel(source({ cacheStorage: broken as unknown as CacheStorage }));
    expect(bytes.length).toBe(4);
    expect(calls).toBe(2);
  });
});
