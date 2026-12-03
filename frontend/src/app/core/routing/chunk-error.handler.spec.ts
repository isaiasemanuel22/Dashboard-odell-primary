import { esErrorDeCarga, puedeRecargar } from './chunk-error.handler';

function storageFalso(): Storage {
  const datos = new Map<string, string>();
  return {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
  } as Storage;
}

describe('chunk-error.handler', () => {
  it('esErrorDeCarga reconoce los mensajes de Chrome, Safari y Firefox', () => {
    expect(
      esErrorDeCarga(
        new TypeError('Failed to fetch dynamically imported module: https://x/chunk-ABC.js'),
      ),
    ).toBeTrue();
    expect(esErrorDeCarga(new TypeError('Importing a module script failed.'))).toBeTrue();
    expect(
      esErrorDeCarga(new TypeError('error loading dynamically imported module: https://x/c.js')),
    ).toBeTrue();
  });

  it('esErrorDeCarga reconoce ChunkLoadError por nombre', () => {
    const error = new Error('Loading chunk 5 failed');
    error.name = 'ChunkLoadError';
    expect(esErrorDeCarga(error)).toBeTrue();
  });

  it('esErrorDeCarga ignora otros errores', () => {
    expect(esErrorDeCarga(new Error('Cannot match any routes'))).toBeFalse();
    expect(esErrorDeCarga('Failed to fetch dynamically imported module')).toBeFalse();
    expect(esErrorDeCarga(undefined)).toBeFalse();
  });

  it('puedeRecargar no deja recargar de nuevo antes de 10 s', () => {
    const storage = storageFalso();
    expect(puedeRecargar(storage, 1_000_000)).toBeTrue();
    expect(puedeRecargar(storage, 1_005_000)).toBeFalse();
    expect(puedeRecargar(storage, 1_011_000)).toBeTrue();
  });

  it('puedeRecargar devuelve false si sessionStorage falla', () => {
    const storage = {
      getItem: () => {
        throw new Error('bloqueado');
      },
    } as unknown as Storage;
    expect(puedeRecargar(storage, 1_000_000)).toBeFalse();
  });
});
