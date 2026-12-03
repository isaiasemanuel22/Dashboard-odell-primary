import { existsSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { NestExpressApplication } from '@nestjs/platform-express';

/** backend/dist/common -> raíz del repo -> frontend/dist/frontend/browser */
export function resolveFrontendDir(): string {
  return resolve(
    __dirname,
    '..',
    '..',
    '..',
    'frontend',
    'dist',
    'frontend',
    'browser',
  );
}

const NO_CACHE_FILES = new Set([
  '/index.html',
  '/ngsw.json',
  '/ngsw-worker.js',
  '/safety-worker.js',
  '/worker-basic.min.js',
]);

/**
 * Sirve el frontend Angular compilado (si existe) con fallback a index.html.
 * Debe registrarse antes de app.listen. No toca las rutas /api.
 */
export function serveFrontend(app: NestExpressApplication): void {
  const dir = resolveFrontendDir();
  const indexFile = join(dir, 'index.html');
  if (!existsSync(indexFile)) {
    return;
  }

  app.useStaticAssets(dir, {
    index: false,
    dotfiles: 'allow',
    setHeaders: (res: ServerResponse, filePath: string) => {
      const urlPath = filePath.slice(dir.length).replace(/\\/g, '/');
      if (NO_CACHE_FILES.has(urlPath)) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (/\.(js|css)$/.test(urlPath)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
      if (urlPath === '/manifest.webmanifest') {
        res.setHeader('Content-Type', 'application/manifest+json');
      } else if (urlPath === '/.well-known/assetlinks.json') {
        res.setHeader('Content-Type', 'application/json');
      }
    },
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      req.path === '/api' ||
      req.path.startsWith('/api/')
    ) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });
}
