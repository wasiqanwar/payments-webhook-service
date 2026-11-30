import { Inject, Injectable, LoggerService } from '@nestjs/common';
import { Writable } from 'node:stream';
import pino, { type DestinationStream, type Logger, type LoggerOptions } from 'pino';
import { APP_CONFIG } from '../config/tokens';
import type { AppConfig } from '../config/env';
import { currentCorrelationId } from './correlation';

export function createLoggerOptions(level: string): LoggerOptions {
  return {
    level,
    messageKey: 'message',
    base: { service: 'payments-webhook-service' },
    mixin() {
      const correlationId = currentCorrelationId();
      return correlationId ? { correlationId } : {};
    },
    redact: {
      paths: [
        'stripeSecretKey',
        'stripeWebhookSecret',
        'secret',
        'webhookSecret',
        'payload',
        'rawBody',
        'authorization',
      ],
      remove: true,
    },
  };
}

export function createRootLogger(level: string, destination?: DestinationStream): Logger {
  return destination
    ? pino(createLoggerOptions(level), destination)
    : pino(createLoggerOptions(level));
}

@Injectable()
export class AppLogger implements LoggerService {
  private readonly logger: Logger;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.logger = createRootLogger(config.logLevel);
  }

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.write('info', message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.write('error', message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.write('warn', message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.write('debug', message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.write('trace', message, optionalParams);
  }

  private write(
    level: 'info' | 'error' | 'warn' | 'debug' | 'trace',
    message: unknown,
    optionalParams: unknown[],
  ): void {
    const context = optionalParams.find((param) => typeof param === 'string');
    if (typeof message === 'string') {
      this.logger[level](context ? { context } : {}, message);
      return;
    }
    if (message && typeof message === 'object') {
      const fields = context ? { context, ...message } : message;
      this.logger[level](fields);
      return;
    }
    this.logger[level]({ context, message: message ?? null }, 'log');
  }
}

export function memoryLogStream(chunks: string[]): Writable {
  return new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
}
