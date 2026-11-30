import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  correlationId: string;
}

export const correlationStorage = new AsyncLocalStorage<RequestContext>();

export function currentCorrelationId(): string | undefined {
  return correlationStorage.getStore()?.correlationId;
}
