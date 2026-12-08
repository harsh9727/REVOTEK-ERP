import { AsyncLocalStorage } from 'node:async_hooks';
import type { IncomingMessage } from 'node:http';

export interface RequestExecutionContext {
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
  module: string | null;
}

const requestIdStore = new WeakMap<IncomingMessage, string>();
const asyncContextStorage = new AsyncLocalStorage<RequestExecutionContext>();

export function setRequestId(req: IncomingMessage, requestId: string): void {
  requestIdStore.set(req, requestId);
}

export function getRequestId(req: IncomingMessage): string {
  return requestIdStore.get(req) ?? 'unknown';
}

export function runWithRequestContext<T>(ctx: RequestExecutionContext, fn: () => T): T {
  return asyncContextStorage.run(ctx, fn);
}

export function getCurrentRequestContext(): RequestExecutionContext | undefined {
  return asyncContextStorage.getStore();
}
