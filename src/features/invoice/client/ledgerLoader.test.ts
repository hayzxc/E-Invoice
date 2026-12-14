import { describe, expect, it, vi } from 'vitest';
import {
  INITIAL_LEDGER_LOAD,
  createLedgerLoader,
  ledgerLoadReducer,
  ledgerLoadingFlags,
  type LedgerLoadState,
} from './ledgerLoader';

/** A deferred promise, so a test decides when a request answers. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets the loader's awaited promise settle. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A loader wired to the reducer the way the view wires it to useReducer. */
function setup() {
  let state: LedgerLoadState = INITIAL_LEDGER_LOAD;
  const loader = createLedgerLoader({
    dispatch: (action) => (state = ledgerLoadReducer(state, action)),
    onSessionExpired: vi.fn(),
  });
  const handlers = () => ({ onLoaded: vi.fn(), onFailed: vi.fn() });
  return { loader, handlers, state: () => state, flags: () => ledgerLoadingFlags(state) };
}

describe('createLedgerLoader', () => {
  it('is a cold start until the first answer, then stops loading', async () => {
    const { loader, handlers, flags } = setup();
    const request = deferred<string>();
    const h = handlers();

    loader.load('k', () => request.promise, h);
    expect(flags()).toEqual({
      isLoading: true,
      isInitialLoading: true,
      isRefreshing: false,
      isNavigatingNext: false,
    });

    request.resolve('rows');
    await flush();
    expect(h.onLoaded).toHaveBeenCalledWith('rows');
    expect(flags().isLoading).toBe(false);
  });

  it('stops loading and keeps the error when the initial load fails', async () => {
    const { loader, handlers, state } = setup();
    const h = handlers();
    loader.load('k', () => Promise.reject(new Error('Server sibuk')), h);
    await flush();

    expect(h.onFailed).toHaveBeenCalledWith('Server sibuk', 'update');
    expect(state()).toEqual({ pending: null, hasLoaded: false, error: 'Server sibuk' });
  });

  it('marks an announced refresh, and passes its reason to a failure', async () => {
    const { loader, handlers, flags } = setup();
    const request = deferred<number>();
    const h = handlers();
    loader.intend('refresh', 'k#1');
    loader.load('k#1', () => request.promise, h);
    expect(flags().isRefreshing).toBe(true);

    request.reject(new Error('Timeout'));
    await flush();
    expect(h.onFailed).toHaveBeenCalledWith('Timeout', 'refresh');
    expect(flags().isRefreshing).toBe(false);
  });

  it('shows the next-page spinner on every accepted click, not only the first', async () => {
    const { loader, handlers, flags } = setup();
    for (const page of [2, 3, 4]) {
      const request = deferred<number>();
      loader.intend('next', `page=${page}`);
      loader.load(`page=${page}`, () => request.promise, handlers());
      expect(flags().isNavigatingNext).toBe(true);
      request.resolve(page);
      await flush();
      expect(flags().isNavigatingNext).toBe(false);
    }
  });

  it('stays busy from the click until the request answers, refusing a second click', async () => {
    const { loader, handlers } = setup();
    const request = deferred<number>();
    loader.intend('next', 'page=2');
    expect(loader.isBusy()).toBe(true);
    loader.load('page=2', () => request.promise, handlers());
    expect(loader.isBusy()).toBe(true);
    request.reject(new Error('Gagal'));
    await flush();
    expect(loader.isBusy()).toBe(false);
  });

  it('clears the error once a retry succeeds', async () => {
    const { loader, handlers, state } = setup();
    loader.load('k', () => Promise.reject(new Error('Server sibuk')), handlers());
    await flush();
    loader.intend('refresh', 'k#1');
    loader.load('k#1', () => Promise.resolve(1), handlers());
    await flush();
    expect(state()).toEqual({ pending: null, hasLoaded: true, error: null });
  });

  it('ignores an older answer that arrives after a newer one', async () => {
    const { loader, handlers, flags } = setup();
    const older = deferred<string>();
    const newer = deferred<string>();
    const olderHandlers = handlers();
    const newerHandlers = handlers();

    loader.load('page=2', () => older.promise, olderHandlers);
    loader.load('page=3', () => newer.promise, newerHandlers);
    newer.resolve('page 3');
    await flush();
    older.resolve('page 2');
    await flush();

    expect(newerHandlers.onLoaded).toHaveBeenCalledWith('page 3');
    expect(olderHandlers.onLoaded).not.toHaveBeenCalled();
    expect(flags().isLoading).toBe(false);
  });

  it('cancels cleanly and keeps the reason for the StrictMode re-run', async () => {
    const { loader, handlers, flags } = setup();
    const h = handlers();
    let signal: AbortSignal | undefined;
    loader.intend('next', 'page=2');
    const cancel = loader.load(
      'page=2',
      (s) => {
        signal = s;
        return Promise.resolve(1);
      },
      h,
    );
    cancel();
    await flush();
    expect(signal?.aborted).toBe(true);
    expect(h.onLoaded).not.toHaveBeenCalled();
    expect(flags().isLoading).toBe(false);

    loader.load('page=2', () => new Promise<number>(() => undefined), handlers());
    expect(flags().isNavigatingNext).toBe(true);
  });
});
