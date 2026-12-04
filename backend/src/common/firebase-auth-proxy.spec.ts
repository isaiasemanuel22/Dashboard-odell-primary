import type { Request, Response } from 'express';
import {
  FIREBASE_AUTH_ORIGIN,
  firebaseAuthProxyMiddleware,
} from './firebase-auth-proxy';

function createRes() {
  const headers: Record<string, string> = {};
  let resolveEnd: (body: Buffer) => void = () => undefined;
  const ended = new Promise<Buffer>((resolve) => (resolveEnd = resolve));
  const res = {
    statusCode: 0,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    setHeader(name: string, value: string) {
      headers[name] = value;
    },
    end(body: Buffer) {
      resolveEnd(body);
    },
  };
  return { res, headers, ended };
}

describe('firebaseAuthProxyMiddleware', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  it('reenvía path, query y status a Firebase', async () => {
    fetchMock.mockResolvedValue(
      new Response('<html>iframe</html>', {
        status: 200,
        headers: { 'content-type': 'text/html', 'content-encoding': 'gzip' },
      }),
    );
    const req = {
      method: 'GET',
      path: '/__/auth/iframe',
      originalUrl: '/__/auth/iframe?apiKey=abc&v=1',
      header: () => undefined,
    } as unknown as Request;
    const { res, headers, ended } = createRes();
    const next = jest.fn();

    firebaseAuthProxyMiddleware(req, res as unknown as Response, next);
    const body = await ended;

    expect(fetchMock).toHaveBeenCalledWith(
      `${FIREBASE_AUTH_ORIGIN}/__/auth/iframe?apiKey=abc&v=1`,
      expect.objectContaining({ method: 'GET', redirect: 'manual' }),
    );
    expect(res.statusCode).toBe(200);
    expect(headers['content-type']).toBe('text/html');
    expect(headers['content-encoding']).toBeUndefined();
    expect(body.toString()).toBe('<html>iframe</html>');
    expect(next).not.toHaveBeenCalled();
  });

  it('no toca otras rutas', () => {
    const req = { method: 'GET', path: '/api/products' } as Request;
    const next = jest.fn();

    firebaseAuthProxyMiddleware(req, {} as Response, next);

    expect(next).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
