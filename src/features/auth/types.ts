export type AuthenticatedUser = {
  id: string;
  username: string;
  displayName: string;
};

export type AuthCheckResult =
  | { ok: true; user: AuthenticatedUser; sessionId: string }
  | { ok: false; reason: 'MISSING_COOKIE' | 'INVALID_OR_EXPIRED' | 'USER_INACTIVE' };
