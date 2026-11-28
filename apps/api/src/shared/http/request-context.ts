import type { IncomingMessage } from 'node:http';

const requestIdStore = new WeakMap<IncomingMessage, string>();

export function setRequestId(req: IncomingMessage, requestId: string): void {
  requestIdStore.set(req, requestId);
}

export function getRequestId(req: IncomingMessage): string {
  return requestIdStore.get(req) ?? 'unknown';
}
