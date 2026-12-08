/**
 * Holds short-lived in-memory password reset grant details between Verify OTP
 * and Reset Password screens so reset tokens are never placed in navigation URL params
 * or written to ordinary persistent storage.
 */
interface PendingResetGrant {
  email: string;
  resetToken: string;
}

let pendingGrant: PendingResetGrant | null = null;

export function setPendingResetGrant(email: string, resetToken: string): void {
  pendingGrant = {
    email: email.trim().toLowerCase(),
    resetToken: resetToken.trim(),
  };
}

export function getPendingResetGrant(): PendingResetGrant | null {
  return pendingGrant;
}

export function clearPendingResetGrant(): void {
  pendingGrant = null;
}
