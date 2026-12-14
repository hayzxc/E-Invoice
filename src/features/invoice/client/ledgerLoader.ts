import { SessionExpiredError } from './ledgerApi';

/**
 * Why a ledger request was made: the "Muat Ulang" button (or a reload after a conflict), the
 * "Berikutnya" button, or anything else (first load, other filters, a page link).
 */
export type LedgerLoadReason = 'refresh' | 'next' | 'update';

export type LedgerLoadState = {
  /** The request whose answer the view waits for; null when none is in flight. */
  pending: { id: number; reason: LedgerLoadReason } | null;
  /** Some request has answered: from then on a load is never a cold start again. */
  hasLoaded: boolean;
  /** Why the latest request failed; cleared by the next request. */
  error: string | null;
};

export const INITIAL_LEDGER_LOAD: LedgerLoadState = {
  pending: null,
  hasLoaded: false,
  error: null,
};

export type LedgerLoadAction =
  | { type: 'started'; id: number; reason: LedgerLoadReason }
  | { type: 'succeeded'; id: number }
  | { type: 'failed'; id: number; message: string }
  /** Aborted, or stopped by an expired session: no answer and no error. */
  | { type: 'cancelled'; id: number }
  | { type: 'errorDismissed' };

/**
 * Only the request in flight may settle the state: an answer for an older one is ignored and
 * returns the same state object, so React skips the render.
 */
export function ledgerLoadReducer(
  state: LedgerLoadState,
  action: LedgerLoadAction,
): LedgerLoadState {
  switch (action.type) {
    case 'started':
      return { ...state, pending: { id: action.id, reason: action.reason }, error: null };
    case 'succeeded':
      if (state.pending?.id !== action.id) return state;
      return { pending: null, hasLoaded: true, error: null };
    case 'failed':
      if (state.pending?.id !== action.id) return state;
      return { ...state, pending: null, error: action.message };
    case 'cancelled':
      if (state.pending?.id !== action.id) return state;
      return { ...state, pending: null };
    case 'errorDismissed':
      return state.error === null ? state : { ...state, error: null };
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}

export type LedgerLoadingFlags = {
  isLoading: boolean;
  /** Nothing has loaded yet: the table shows a centered spinner instead of the empty state. */
  isInitialLoading: boolean;
  isRefreshing: boolean;
  isNavigatingNext: boolean;
};

export function ledgerLoadingFlags(state: LedgerLoadState): LedgerLoadingFlags {
  const reason = state.pending?.reason ?? null;
  return {
    isLoading: reason !== null,
    isInitialLoading: reason !== null && !state.hasLoaded,
    isRefreshing: reason === 'refresh',
    isNavigatingNext: reason === 'next',
  };
}

export type LedgerLoadHandlers<T> = {
  onLoaded: (result: T) => void;
  onFailed: (message: string, reason: LedgerLoadReason) => void;
};

/**
 * Runs the ledger requests of the view, one at a time: a new request aborts the one in flight,
 * and only the latest may report back, so a slow answer never overwrites a newer one.
 *
 * A button announces its request with `intend` before the URL or the reload key changes; the
 * request that follows for that key carries the button's reason. The intent survives a cancelled
 * request (React's StrictMode runs an effect twice) and ends when its request answers or a request
 * for another key starts.
 */
export function createLedgerLoader({
  dispatch,
  onSessionExpired,
}: {
  dispatch: (action: LedgerLoadAction) => void;
  onSessionExpired: () => void;
}) {
  let lastId = 0;
  let current: { id: number; controller: AbortController } | null = null;
  let intent: { reason: Exclude<LedgerLoadReason, 'update'>; key: string } | null = null;

  const cancel = (id: number) => {
    if (current?.id !== id) return;
    current.controller.abort();
    current = null;
    dispatch({ type: 'cancelled', id });
  };

  return {
    /** Marks the next request for `key` as made by the refresh or the next-page button. */
    intend(reason: Exclude<LedgerLoadReason, 'update'>, key: string): void {
      intent = { reason, key };
    },

    /** A request is in flight or announced: another click must not start a second one. */
    isBusy(): boolean {
      return current !== null || intent !== null;
    },

    /** Starts a request for `key`; the returned function cancels it (an effect's cleanup). */
    load<T>(
      key: string,
      fetch: (signal: AbortSignal) => Promise<T>,
      handlers: LedgerLoadHandlers<T>,
    ): () => void {
      current?.controller.abort();
      if (intent && intent.key !== key) intent = null;
      const reason = intent?.reason ?? 'update';
      const id = ++lastId;
      const controller = new AbortController();
      current = { id, controller };
      dispatch({ type: 'started', id, reason });

      const isCurrent = () => current?.id === id && !controller.signal.aborted;
      const settle = () => {
        current = null;
        if (intent?.key === key) intent = null;
      };

      void (async () => {
        try {
          const result = await fetch(controller.signal);
          if (!isCurrent()) return;
          settle();
          handlers.onLoaded(result);
          dispatch({ type: 'succeeded', id });
        } catch (error) {
          if (!isCurrent()) return;
          settle();
          if (error instanceof SessionExpiredError) {
            dispatch({ type: 'cancelled', id });
            onSessionExpired();
            return;
          }
          const message = error instanceof Error ? error.message : 'Gagal terhubung ke server.';
          handlers.onFailed(message, reason);
          dispatch({ type: 'failed', id, message });
        }
      })();

      return () => cancel(id);
    },

    /** The view unmounts: abort the request in flight and forget any intent. */
    dispose(): void {
      current?.controller.abort();
      current = null;
      intent = null;
    },
  };
}

export type LedgerLoader = ReturnType<typeof createLedgerLoader>;
