import { NextResponse, type NextRequest } from 'next/server';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }
  return NextResponse.json({ user: auth.user });
}
