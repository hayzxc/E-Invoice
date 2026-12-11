import type { AuthenticatedUser } from './types';

/** The only page a VIEWER account may open. */
export const VIEWER_HOME_PATH = '/pencatatan';

export const VIEWER_FORBIDDEN_MESSAGE = 'Akun pelihat hanya dapat melihat pencatatan.';

export function isViewer(user: Pick<AuthenticatedUser, 'role'>): boolean {
  return user.role === 'VIEWER';
}
