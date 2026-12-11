import type { UserRole } from '@/generated/prisma/enums';

export type AuthenticatedUser = {
  id: string;
  username: string;
  displayName: string;
  /** ADMIN has full access; VIEWER may only read the Pencatatan ledger. */
  role: UserRole;
};

export type AuthCheckResult =
  | { ok: true; user: AuthenticatedUser; sessionId: string }
  | { ok: false; reason: 'MISSING_COOKIE' | 'INVALID_OR_EXPIRED' | 'USER_INACTIVE' };
