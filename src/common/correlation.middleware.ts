import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { correlationStorage } from './correlation';

const CORRELATION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

@Injectable()
export class CorrelationMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.header('x-request-id');
    const correlationId =
      incoming && CORRELATION_ID_PATTERN.test(incoming) ? incoming : randomUUID();
    res.setHeader('x-request-id', correlationId);
    correlationStorage.run({ correlationId }, () => {
      next();
    });
  }
}
