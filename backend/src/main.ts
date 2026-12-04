import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { EtagInterceptor } from './common/interceptors/etag.interceptor';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import { AppConfigService } from './config/app-config.service';
import { ensureUploadsDir } from './upload/upload.paths';
import { serveFrontend } from './common/static-frontend';
import { proxyFirebaseAuth } from './common/firebase-auth-proxy';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // El webhook de Meta valida la firma sobre el cuerpo crudo.
    rawBody: true,
  });
  const config = app.get(AppConfigService);

  app.setGlobalPrefix('api');
  // La app también sirve el frontend (Angular + login de Google con popup):
  // se desactivan la CSP y la política de apertura de ventanas (COOP), y se
  // deja pasar el recurso entre orígenes (la API se consume desde Netlify).
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(requestIdMiddleware);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor(), new EtagInterceptor());

  app.enableCors({
    origin: config.corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-Id',
      'If-None-Match',
      'X-Api-Key',
    ],
    exposedHeaders: ['X-Request-Id', 'ETag'],
  });
  ensureUploadsDir();
  proxyFirebaseAuth(app);
  serveFrontend(app);
  app.enableShutdownHooks();

  await app.listen(config.port);
  console.log(`API corriendo en http://localhost:${config.port}/api`);
}
void bootstrap();
