import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { AppLogger } from './logger';
import { currentCorrelationId } from './correlation';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: AppLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const message =
      exception instanceof HttpException ? exceptionMessage(exception) : 'Internal server error';

    this.logger.error({
      event: 'http.error',
      outcome: String(status),
      err: exception instanceof Error ? exception.message : 'unknown error',
    });

    const body: { statusCode: number; message: string | string[]; correlationId?: string } = {
      statusCode: status,
      message,
    };
    const correlationId = currentCorrelationId();
    if (correlationId) {
      body.correlationId = correlationId;
    }
    response.status(status).json(body);
  }
}

function exceptionMessage(exception: HttpException): string | string[] {
  const payload = exception.getResponse();
  if (typeof payload === 'string') {
    return payload;
  }
  if (typeof payload === 'object' && payload && 'message' in payload) {
    const message = (payload as { message?: unknown }).message;
    if (typeof message === 'string' || (Array.isArray(message) && message.every(isString))) {
      return message;
    }
  }
  return exception.message;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}
