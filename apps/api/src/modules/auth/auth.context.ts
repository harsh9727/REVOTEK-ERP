import type { IncomingMessage } from 'node:http';
import type { UserStatus } from '@revotek/shared';

export interface AuthContext {
  user: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    status: UserStatus;
    mustChangePassword: boolean;
    lastLoginAt: string | null;
  };
  roles: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  permissions: string[];
  sessionId: string;
  sessionLastSeenAt?: Date | null;
  csrfToken: string;
  authScheme: 'cookie' | 'bearer';
}

const authContextStore = new WeakMap<IncomingMessage, AuthContext>();

export function setAuthContext(req: IncomingMessage, context: AuthContext): void {
  authContextStore.set(req, context);
}

export function getAuthContext(req: IncomingMessage): AuthContext | undefined {
  return authContextStore.get(req);
}
