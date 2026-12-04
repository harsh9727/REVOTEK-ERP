import type { Response } from 'express';

export interface SseNotificationPayload {
  id: string;
  category: string;
  module: string;
  priority: string;
  severity: string;
  title: string;
  message: string;
  actionPath: string | null;
  createdAt: string;
}

class NotificationStreamHub {
  private readonly clients = new Map<string, Set<Response>>();

  addClient(userId: string, res: Response): void {
    let set = this.clients.get(userId);
    if (!set) {
      set = new Set();
      this.clients.set(userId, set);
    }
    set.add(res);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    this.writeEvent(res, 'connected', {
      connectedAt: new Date().toISOString(),
    });

    const heartbeat = setInterval(() => {
      try {
        res.write(': keep-alive\n\n');
      } catch {
        clearInterval(heartbeat);
        this.removeClient(userId, res);
      }
    }, 25_000);
    heartbeat.unref();

    res.on('close', () => {
      clearInterval(heartbeat);
      this.removeClient(userId, res);
    });
  }

  removeClient(userId: string, res: Response): void {
    const set = this.clients.get(userId);
    if (!set) return;
    set.delete(res);
    if (set.size === 0) {
      this.clients.delete(userId);
    }
  }

  pushNotificationToUsers(userIds: string[], payload: SseNotificationPayload): void {
    const uniqueUsers = Array.from(new Set(userIds));
    for (const userId of uniqueUsers) {
      const set = this.clients.get(userId);
      if (!set || set.size === 0) continue;
      for (const res of set) {
        this.writeEvent(res, 'notification', payload);
      }
    }
  }

  pushSyncToUser(userId: string, reason: string): void {
    const set = this.clients.get(userId);
    if (!set || set.size === 0) return;
    for (const res of set) {
      this.writeEvent(res, 'sync', { reason, ts: new Date().toISOString() });
    }
  }

  getActiveConnectionCount(): number {
    let total = 0;
    for (const set of this.clients.values()) {
      total += set.size;
    }
    return total;
  }

  private writeEvent(res: Response, event: string, data: unknown): void {
    try {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Ignore closed socket errors
    }
  }
}

export const notificationStreamHub = new NotificationStreamHub();
