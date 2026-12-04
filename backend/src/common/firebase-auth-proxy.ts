import type { NextFunction, Request, Response } from 'express';
import { NestExpressApplication } from '@nestjs/platform-express';

/** authDomain original del proyecto de Firebase (no es secreto). */
export const FIREBASE_AUTH_ORIGIN = 'https://dashboard-odell-2.firebaseapp.com';

const PROXY_PREFIXES = ['/__/auth/', '/__/firebase/'];
const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'content-type',
  'user-agent',
];
const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'cache-control',
  'location',
];

async function readBody(
  req: Request,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return undefined;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

export function firebaseAuthProxyMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!PROXY_PREFIXES.some((prefix) => req.path.startsWith(prefix))) {
    next();
    return;
  }

  void (async () => {
    const headers: Record<string, string> = {};
    for (const name of FORWARDED_REQUEST_HEADERS) {
      const value = req.header(name);
      if (value) {
        headers[name] = value;
      }
    }
    const upstream = await fetch(FIREBASE_AUTH_ORIGIN + req.originalUrl, {
      method: req.method,
      headers,
      body: await readBody(req),
      redirect: 'manual',
    });
    res.status(upstream.status);
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) {
        res.setHeader(name, value);
      }
    }
    res.end(Buffer.from(await upstream.arrayBuffer()));
  })().catch(next);
}

/**
 * Sirve el handler de login de Firebase desde el mismo dominio de la app.
 * Con authDomain en otro dominio, Chrome bloquea el almacenamiento del iframe
 * y signInWithPopup falla con auth/network-request-failed.
 * Debe registrarse antes de serveFrontend (su fallback a index.html).
 */
export function proxyFirebaseAuth(app: NestExpressApplication): void {
  app.use(firebaseAuthProxyMiddleware);
}
