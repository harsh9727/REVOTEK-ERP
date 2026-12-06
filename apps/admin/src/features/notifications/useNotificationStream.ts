import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/shared/ToastProvider';
import { clientEnv } from '@/config/env';
import { broadcastNotificationSync } from './notification-helpers';

interface StreamAlertEvent {
  id: string;
  title: string;
  message: string;
  priority?: string;
  severity?: string;
  actionPath?: string | null;
}

function playGentleAlertChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.03, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignore autoplay AudioContext restrictions
  }
}

export function useNotificationStream(enabled: boolean, soundEnabled = true): void {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  React.useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return;
    }

    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      source = new EventSource(`${clientEnv.VITE_API_BASE_URL}/notifications/stream`, {
        withCredentials: true,
      });

      source.addEventListener('notification', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent<string>).data) as StreamAlertEvent;
          void queryClient.invalidateQueries({ queryKey: ['notifications'] });
          broadcastNotificationSync();

          if (soundEnabled) playGentleAlertChime();

          if (payload.priority === 'critical' || payload.severity === 'critical') {
            toast.error(payload.title, payload.message);
          } else if (payload.priority === 'high' || payload.severity === 'warning') {
            toast.warning(payload.title, payload.message);
          } else {
            toast.info(payload.title, payload.message);
          }
        } catch {
          // Ignore malformed event
        }
      });

      source.addEventListener('sync', () => {
        void queryClient.invalidateQueries({ queryKey: ['notifications'] });
        broadcastNotificationSync();
      });

      source.onerror = () => {
        if (source) {
          source.close();
          source = null;
        }
        if (!closed) {
          reconnectTimer = setTimeout(connect, 5000);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (source) source.close();
    };
  }, [enabled, soundEnabled, queryClient, toast]);
}
