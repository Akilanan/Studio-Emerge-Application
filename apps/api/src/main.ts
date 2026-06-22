import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Security headers (HSTS, X-Content-Type-Options, frameguard, etc.). This is a JSON API, so the
  // default CSP is unnecessary and only adds overhead — disable it and keep the transport headers.
  app.use(helmet({ contentSecurityPolicy: false }));

  // Behind a proxy/load balancer (e.g. Render), trust X-Forwarded-For so @Ip() resolves the real
  // client address — otherwise per-IP brute-force throttling sees only the proxy's IP.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // CORS allowlist from CORS_ORIGIN (comma-separated). Empty entries are dropped so a stray comma
  // can't produce an empty-string origin. In production CORS_ORIGIN must be set explicitly — never
  // fall back to localhost (which would silently break the real frontend).
  const origins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (origins.length === 0) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('CORS_ORIGIN must be set in production (e.g. https://dhanvanth.dpdns.org).');
    }
    origins.push('http://localhost:5173');
  }
  app.enableCors({ origin: origins, credentials: true });

  // Local default is 3009 (set via apps/api/.env PORT) — ports 3000/3001 on this machine are held by
  // other services. Hosting platforms (e.g. Render) inject PORT, so production is unaffected.
  const port = Number(process.env.PORT ?? 3009);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`API listening on http://localhost:${port}/api/v1`);
}

void bootstrap();
