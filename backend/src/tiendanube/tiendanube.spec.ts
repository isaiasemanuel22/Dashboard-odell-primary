import {
  BadGatewayException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { ProductRepository } from '../store/repositories';
import { TiendanubeClient } from './tiendanube.client';
import { TiendanubeController } from './tiendanube.controller';

const TOKEN = 'token-secreto-123';

function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

function setup(overrides: Partial<Record<string, unknown>> = {}) {
  const env: Record<string, unknown> = {
    TIENDANUBE_ACCESS_TOKEN: TOKEN,
    TIENDANUBE_STORE_ID: '123',
    ...overrides,
  };
  const config = new AppConfigService({
    get: (key: string) => env[key],
  } as never);
  const client = new TiendanubeClient(config);
  const controller = new TiendanubeController(
    config,
    client,
    {
      findAll: () => [],
    } as unknown as ProductRepository,
    { findAll: () => [] } as never,
    { variantContext: () => ({ characteristics: [], colors: [] }) } as never,
    {} as never,
    { productSupplyPricing: () => [] } as never,
  );
  return { config, client, controller };
}

describe('Tiendanube (solo lectura)', () => {
  let fetchMock: jest.SpyInstance;
  let warn: jest.SpyInstance;

  const calls = () => fetchMock.mock.calls as Array<[string, RequestInit]>;

  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    // Todo lo que sale a la red es un GET a la API, y el token no se filtra.
    for (const [url, init] of calls()) {
      expect(init.method).toBe('GET');
      expect(init.body).toBeUndefined();
      expect(url.startsWith('https://api.tiendanube.com/2025-03/123/')).toBe(
        true,
      );
    }
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN);
    jest.restoreAllMocks();
  });

  it('manda Authorization y User-Agent', async () => {
    fetchMock.mockResolvedValue(
      json({
        name: { es: 'Odell Store' },
        main_language: 'es',
        main_currency: 'ARS',
      }),
    );
    const { controller } = setup();
    await expect(controller.status()).resolves.toEqual({
      connected: true,
      tokenConfigured: true,
      storeIdConfigured: true,
      storeId: '123',
      storeName: 'Odell Store',
      currency: 'ARS',
      error: null,
    });
    expect(calls()[0][1].headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      'User-Agent': 'Odell Dashboard (https://odellstore.mitiendanube.com)',
    });
  });

  it('sin configurar no sale a la red', async () => {
    const { controller, config } = setup({ TIENDANUBE_STORE_ID: 'abc' });
    expect(config.tiendanubeConfigured).toBe(false);
    await expect(controller.status()).resolves.toMatchObject({
      connected: false,
      tokenConfigured: true,
      storeIdConfigured: false,
      storeId: null,
    });
    await expect(controller.priceComparison()).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('con 403 en /store pero productos legibles queda conectada', async () => {
    fetchMock
      .mockResolvedValueOnce(json({}, 403))
      .mockResolvedValueOnce(json([]));
    await expect(setup().controller.status()).resolves.toMatchObject({
      connected: true,
      storeName: null,
      error: null,
    });
  });

  it.each([
    [401, /token de Tiendanube no es válido/],
    [403, /no tiene permiso/],
    [404, /No se encontró la tienda/],
  ])('explica el %i sin mostrar el token', async (status, message) => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(json({ description: TOKEN }, status)),
    );
    const { controller } = setup();
    const result = await controller.status();
    expect(result.connected).toBe(false);
    expect(result.error).toMatch(message);
    expect(JSON.stringify(result)).not.toContain(TOKEN);

    const error = await controller.priceComparison().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadGatewayException);
    expect((error as BadGatewayException).message).toMatch(message);
  });

  it('no propaga el error de red original', async () => {
    fetchMock.mockRejectedValue(
      new TypeError(`Invalid header: Bearer ${TOKEN}`),
    );
    const result = await setup().controller.status();
    expect(result.error).toMatch(/no respondió/);
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  it('ante un 429 espera y reintenta una sola vez', async () => {
    const limited = () => json({}, 429, { 'x-rate-limit-reset': '5' });
    fetchMock
      .mockResolvedValueOnce(limited())
      .mockResolvedValueOnce(json([{ id: 1 }]));
    await expect(setup().client.listProducts()).resolves.toEqual([{ id: 1 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockClear();
    fetchMock.mockImplementation(() => Promise.resolve(limited()));
    await expect(setup().client.listProducts()).rejects.toMatchObject({
      status: 429,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('pagina con Link usando solo el número de página', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json([{ id: 1 }], 200, {
          link: '<https://otro.example/products?page=2&per_page=200>; rel="next"',
        }),
      )
      .mockResolvedValueOnce(
        json([{ id: 2 }], 200, {
          link: '<https://otro.example/products?page=1>; rel="prev"',
        }),
      );
    await expect(setup().client.listProducts()).resolves.toHaveLength(2);
    expect(calls()[1][0]).toBe(
      'https://api.tiendanube.com/2025-03/123/products?page=2&per_page=200',
    );
  });

  it('pagina con x-total-count', async () => {
    fetchMock
      .mockResolvedValueOnce(json([{ id: 1 }], 200, { 'x-total-count': '2' }))
      .mockResolvedValueOnce(json([{ id: 2 }], 200, { 'x-total-count': '2' }));
    await expect(setup().client.listProducts()).resolves.toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('toma un 404 después de la primera página como fin', async () => {
    fetchMock
      .mockResolvedValueOnce(json([{ id: 1 }], 200, { 'x-total-count': '9' }))
      .mockResolvedValueOnce(json({}, 404));
    await expect(setup().client.listProducts()).resolves.toEqual([{ id: 1 }]);
  });

  it('corta en el tope de páginas en vez de devolver un catálogo recortado', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(json([{ id: 1 }], 200, { 'x-total-count': '100000' })),
    );
    await expect(setup().client.listProducts()).rejects.toThrow(
      /demasiados productos/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(50);
  });

  it('devuelve la comparación', async () => {
    fetchMock.mockResolvedValue(json([{ id: 7, name: { es: 'Mate' } }]));
    const result = await setup().controller.priceComparison();
    expect(result.summary.onlyInStore).toBe(1);
    expect(new Date(result.comparedAt).toISOString()).toBe(result.comparedAt);
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });
});
