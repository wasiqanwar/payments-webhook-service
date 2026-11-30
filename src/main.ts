import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppLogger } from './common/logger';
import type { AppConfig } from './config/env';
import { APP_CONFIG } from './config/tokens';
import { setupHttpApp } from './setup-app';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    bufferLogs: true,
  });
  app.enableShutdownHooks();
  const logger = app.get(AppLogger);
  app.useLogger(logger);
  setupHttpApp(app);

  const config = app.get<AppConfig>(APP_CONFIG);
  await app.listen(config.port, '0.0.0.0');
  logger.log({ event: 'app.listening', port: config.port });
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  process.stderr.write(`Failed to start: ${message}\n`);
  process.exit(1);
});
