import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/features/auth/components/LoginForm';
import { getPageUser, safeNextPath } from '@/features/auth/server/guards';

export const metadata: Metadata = {
  title: 'Login — E-Invoice',
};

// Light sky blue in the top-left corner, deepening to navy bottom-right. The radial layer darkens
// the centre column so white text keeps at least 4.5:1 contrast wherever the form sits.
const BACKGROUND = [
  'radial-gradient(ellipse 60% 75% at 50% 52%, rgba(8, 28, 66, 0.42), rgba(8, 28, 66, 0) 72%)',
  'radial-gradient(circle at 8% 6%, rgba(214, 232, 255, 0.9), rgba(214, 232, 255, 0) 38%)',
  'radial-gradient(circle at 92% 96%, rgba(6, 26, 64, 0.85), rgba(6, 26, 64, 0) 45%)',
  'linear-gradient(135deg, #8fbaf6 0%, #5b8fdc 30%, #3f74c4 55%, #2b5aa6 78%, #173d7e 100%)',
].join(', ');

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(typeof next === 'string' ? next : null);

  if (await getPageUser()) {
    redirect(nextPath);
  }

  return (
    <main
      className="flex min-h-dvh flex-col items-center px-6 pt-12 pb-8 text-white"
      style={{ background: BACKGROUND, backgroundColor: '#2b5aa6' }}
    >
      <div className="flex w-full flex-1 items-center justify-center py-6">
        <LoginForm nextPath={nextPath} />
      </div>
      <footer className="mt-10 text-center text-[13px] tracking-wide text-white/85">
        Prana Argentum Corporation · Surabaya
      </footer>
    </main>
  );
}
