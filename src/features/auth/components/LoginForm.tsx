'use client';

import { useId, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { AlertCircle, Eye, EyeOff, Loader2, LockKeyhole, UserRound } from 'lucide-react';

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

// Underline field on the blue background. placeholder=" " lets the label sit in the field while it
// is empty and float above it (peer-placeholder-shown) once focused or filled, autofill included.
// The long background transition keeps the browser's autofill tint from painting a white box.
const inputClass =
  'peer block w-full rounded-none border-0 border-b-2 border-white/60 bg-transparent pt-6 pb-2.5 pl-10 text-[16px] text-white caret-white transition-colors duration-200 placeholder:text-transparent hover:border-white/80 focus:border-white focus:outline-none aria-invalid:border-[#ffb4a8] autofill:[-webkit-text-fill-color:#fff] autofill:[transition:background-color_600000s_0s,color_600000s_0s]';

// Floats with translate + scale only (GPU-composited) instead of animating top/font-size, which
// re-lays out text every frame and stutters. motion-keep exempts it from the global reduced-motion
// reset in globals.css: it is a 22px nudge, not the kind of large movement that setting guards against.
const floatingLabelClass =
  'motion-keep pointer-events-none absolute top-6 left-10 origin-left text-[16px] leading-6 font-medium tracking-wide text-white/85 -translate-y-[22px] scale-75 transition-[translate,scale,color] duration-200 ease-out peer-placeholder-shown:translate-y-0 peer-placeholder-shown:scale-100 peer-placeholder-shown:text-white/90 peer-focus:-translate-y-[22px] peer-focus:scale-75 peer-focus:text-white';

const fieldIconClass =
  'pointer-events-none absolute bottom-3 left-0.5 h-[22px] w-[22px] text-white';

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
      className="flex w-full max-w-[24rem] flex-col items-center"
    >
      <div className="flex h-32 w-32 items-center justify-center rounded-full bg-white shadow-[0_0_0_10px_rgba(255,255,255,0.18),0_18px_40px_-12px_rgba(6,26,64,0.55)] sm:h-36 sm:w-36">
        <Image
          src="/logo.png"
          alt="Logo Prana Argentum Corporation"
          width={1112}
          height={1280}
          priority
          className="h-auto w-[58%]"
        />
      </div>

      {/* pl balances the trailing letter-spacing so the title stays optically centred. */}
      <h1
        id={headingId}
        className="mt-9 pl-[0.26em] text-center text-[20px] leading-tight font-light tracking-[0.26em] whitespace-nowrap uppercase sm:pl-[0.32em] sm:text-[30px] sm:tracking-[0.32em]"
      >
        E-Invoice Login
      </h1>

      <div className="mt-11 w-full space-y-7">
        <div className="relative">
          <UserRound className={fieldIconClass} aria-hidden="true" />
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
            placeholder=" "
            className={`${inputClass} pr-2`}
          />
          <label htmlFor="username" className={floatingLabelClass}>
            Username
          </label>
        </div>

        <div className="relative">
          <LockKeyhole className={fieldIconClass} aria-hidden="true" />
          <div>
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
              placeholder=" "
              className={`${inputClass} pr-12`}
            />
            <label htmlFor="password" className={floatingLabelClass}>
              Password
            </label>
            <button
              type="button"
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              aria-describedby={toggleWarningId}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-0 bottom-1 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-white/80 transition-colors duration-200 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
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

      {hasError ? (
        <div
          id={errorId}
          role="alert"
          aria-live="assertive"
          className="mt-8 flex w-full items-start gap-2.5 rounded-[6px] bg-white px-3.5 py-3 text-[14px] font-medium text-[#b42318] shadow-[0_8px_24px_-12px_rgba(6,26,64,0.5)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{state.message}</span>
        </div>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className={`${hasError ? 'mt-5' : 'mt-10'} inline-flex min-h-[3.25rem] w-full cursor-pointer items-center justify-center gap-2 rounded-[4px] bg-[#0b2a5b] px-4 text-[15px] font-semibold tracking-[0.22em] text-white uppercase shadow-[0_14px_30px_-14px_rgba(4,18,46,0.9)] transition-colors duration-200 hover:bg-[#08214a] focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#2b5aa6] disabled:cursor-not-allowed disabled:opacity-75`}
      >
        {submitting ? (
          <>
            <Loader2
              // Spins even under reduced motion (globals.css exempts .animate-spin).
              className="h-4 w-4 animate-spin"
              aria-hidden="true"
            />
            <span className="tracking-normal normal-case">Memeriksa akun...</span>
          </>
        ) : (
          <span>Login</span>
        )}
      </button>

      <p className="mt-6 text-center text-[13px] leading-relaxed text-white/90">
        Lupa password? Hubungi admin.
      </p>
    </form>
  );
}
