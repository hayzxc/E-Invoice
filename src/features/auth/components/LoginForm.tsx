'use client';

import { useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react';

type FormState =
  { status: 'idle' } | { status: 'submitting' } | { status: 'error'; message: string };

const UNREACHABLE_MESSAGE = 'Gagal terhubung ke server. Silakan coba lagi.';

async function readErrorMessage(res: Response): Promise<string> {
  const body: unknown = await res.json().catch(() => undefined);
  if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
    return body.error;
  }
  return 'Login gagal. Silakan coba lagi.';
}

const inputClass =
  'block min-h-12 w-full rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[16px] text-[var(--text)] transition-colors placeholder:text-[var(--muted)]/60 focus:border-[var(--accent)] focus:outline-none focus-visible:ring-3 focus-visible:ring-[var(--accent)]/20 aria-invalid:border-[var(--danger)]/60';

/** Credentials go to the server only; the session token comes back solely as an HttpOnly cookie. */
export function LoginForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [state, setState] = useState<FormState>({ status: 'idle' });
  const [showPassword, setShowPassword] = useState(false);

  const usernameRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const errorId = useId();
  const toggleWarningId = useId();

  const clearErrorOnEdit = () => {
    if (state.status === 'error') {
      setState({ status: 'idle' });
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState({ status: 'submitting' });
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: String(form.get('username') ?? ''),
          password: String(form.get('password') ?? ''),
        }),
      });
      if (!res.ok) {
        setState({ status: 'error', message: await readErrorMessage(res) });
        usernameRef.current?.focus();
        return;
      }
      router.replace(nextPath);
      router.refresh();
    } catch {
      setState({ status: 'error', message: UNREACHABLE_MESSAGE });
    }
  };

  const submitting = state.status === 'submitting';
  const hasError = state.status === 'error';

  return (
    <form
      aria-labelledby={headingId}
      onSubmit={(e) => void handleSubmit(e)}
      className="w-full max-w-[22rem]"
    >
      <h1
        id={headingId}
        className="text-[28px] leading-tight font-bold tracking-tight text-[var(--text)]"
      >
        Masuk
      </h1>
      <p className="mt-2 text-[15px] leading-relaxed text-[var(--muted)]">
        Gunakan akun admin yang diberikan pengelola sistem.
      </p>

      {hasError ? (
        <div
          id={errorId}
          role="alert"
          aria-live="assertive"
          className="mt-6 flex items-start gap-2.5 border-l-3 border-[var(--danger)] bg-[var(--danger)]/8 py-2.5 pr-3 pl-3 text-[14px] font-medium text-[var(--danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{state.message}</span>
        </div>
      ) : null}

      <div className="mt-7 space-y-5">
        <div>
          <label htmlFor="username" className="mb-1.5 block text-[14px] font-semibold">
            Username
          </label>
          <input
            ref={usernameRef}
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            required
            minLength={3}
            maxLength={32}
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? errorId : undefined}
            onChange={clearErrorOnEdit}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="password" className="mb-1.5 block text-[14px] font-semibold">
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              enterKeyHint="done"
              required
              minLength={8}
              maxLength={128}
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              onChange={clearErrorOnEdit}
              className={`${inputClass} pr-12`}
            />
            <button
              type="button"
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              aria-describedby={toggleWarningId}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute top-1/2 right-1.5 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[4px] text-[var(--muted)] transition-colors hover:text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              {showPassword ? (
                <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>
            <span id={toggleWarningId} className="sr-only">
              Peringatan: menampilkan password akan memperlihatkan karakter di layar.
            </span>
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="mt-7 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[6px] bg-[var(--accent)] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
      >
        {submitting ? (
          <>
            <Loader2
              className="h-4 w-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span>Memeriksa akun...</span>
          </>
        ) : (
          <span>Masuk</span>
        )}
      </button>

      <p className="mt-6 text-[13px] leading-relaxed text-[var(--muted)]">
        Lupa password? Minta pengelola sistem untuk mengaturnya ulang. Sesi berakhir otomatis
        setelah 12 jam.
      </p>
    </form>
  );
}
