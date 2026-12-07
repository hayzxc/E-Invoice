import type { PencatatanRow } from '../logic/pencatatan';
import type { PaymentState, PaymentStatusFilter } from '../schema';
import { SessionExpiredError } from './ledgerApi';

/** The invoices of one opened recap customer. */
export type CustomerDetail =
  | { status: 'loading' }
  | { status: 'loaded'; rows: PencatatanRow[] }
  | { status: 'failed'; message: string };

/** Cached details per customer key, valid for the filters they were loaded with. */
export type CustomerDetailsState = ReadonlyMap<string, CustomerDetail>;

export const EMPTY_CUSTOMER_DETAILS: CustomerDetailsState = new Map();

export type CustomerDetailsAction =
  | { type: 'requested'; customerKey: string }
  | { type: 'loaded'; customerKey: string; rows: PencatatanRow[] }
  | { type: 'failed'; customerKey: string; message: string }
  | { type: 'cancelled'; customerKey: string }
  | {
      type: 'paymentChanged';
      id: string;
      payment: PaymentState;
      /** The status filter in the URL when the change was saved. */
      statusFilter: PaymentStatusFilter;
    }
  | { type: 'rowChanged'; row: PencatatanRow }
  | { type: 'rowRemoved'; id: string }
  | { type: 'reset' };

/** Applies `change` to the loaded rows of every customer; other entries stay as they are. */
function mapLoadedRows(
  state: CustomerDetailsState,
  change: (rows: PencatatanRow[]) => PencatatanRow[],
): CustomerDetailsState {
  const next = new Map(state);
  for (const [key, detail] of state) {
    if (detail.status === 'loaded') {
      next.set(key, { status: 'loaded', rows: change(detail.rows) });
    }
  }
  return next;
}

export function customerDetailsReducer(
  state: CustomerDetailsState,
  action: CustomerDetailsAction,
): CustomerDetailsState {
  switch (action.type) {
    case 'requested':
      return new Map(state).set(action.customerKey, { status: 'loading' });
    case 'loaded':
      return new Map(state).set(action.customerKey, { status: 'loaded', rows: action.rows });
    case 'failed':
      return new Map(state).set(action.customerKey, {
        status: 'failed',
        message: action.message,
      });
    case 'cancelled': {
      const next = new Map(state);
      next.delete(action.customerKey);
      return next;
    }
    case 'paymentChanged': {
      const stillMatches =
        action.statusFilter === 'ALL' || action.payment.paymentStatus === action.statusFilter;
      return mapLoadedRows(state, (rows) =>
        rows.flatMap((row) => {
          if (row.id !== action.id) return [row];
          // A reload may already hold a newer change by another admin.
          if (row.payment.paymentVersion > action.payment.paymentVersion) return [row];
          return stillMatches ? [{ ...row, payment: action.payment }] : [];
        }),
      );
    }
    case 'rowChanged':
      return mapLoadedRows(state, (rows) =>
        rows.map((row) => (row.id === action.row.id ? action.row : row)),
      );
    case 'rowRemoved':
      return mapLoadedRows(state, (rows) => rows.filter((row) => row.id !== action.id));
    case 'reset':
      return EMPTY_CUSTOMER_DETAILS;
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}

/**
 * Loads a customer's invoices the first time its recap row opens and keeps them while the filters
 * stay the same. `reset` (a filter change) aborts every request in flight, so a late answer for
 * the old filters can never fill the cache of the new ones.
 *
 * The loader keeps its own record of what it loaded instead of reading the view's state: React
 * applies a dispatch on the next render, so right after `reset` that state still holds the old rows.
 */
export function createCustomerDetailsLoader({
  fetchDetail,
  dispatch,
  onSessionExpired,
}: {
  fetchDetail: (customerKey: string, signal: AbortSignal) => Promise<PencatatanRow[]>;
  dispatch: (action: CustomerDetailsAction) => void;
  onSessionExpired: () => void;
}) {
  const inFlight = new Map<string, AbortController>();
  /** Customers loaded since the last reset; their rows live in the reducer's state. */
  const loaded = new Set<string>();

  const abortAll = () => {
    for (const controller of inFlight.values()) controller.abort();
    inFlight.clear();
  };

  return {
    /** Starts loading unless the customer is cached or already loading; a failure retries. */
    load(customerKey: string): void {
      if (loaded.has(customerKey) || inFlight.has(customerKey)) return;

      const controller = new AbortController();
      inFlight.set(customerKey, controller);
      dispatch({ type: 'requested', customerKey });

      fetchDetail(customerKey, controller.signal).then(
        (rows) => {
          if (controller.signal.aborted) return;
          inFlight.delete(customerKey);
          loaded.add(customerKey);
          dispatch({ type: 'loaded', customerKey, rows });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          inFlight.delete(customerKey);
          if (error instanceof SessionExpiredError) {
            dispatch({ type: 'cancelled', customerKey });
            onSessionExpired();
            return;
          }
          dispatch({
            type: 'failed',
            customerKey,
            message: error instanceof Error ? error.message : 'Gagal terhubung ke server.',
          });
        },
      );
    },

    /** The filters changed: drop every cached detail and abort the requests in flight. */
    reset(): void {
      abortAll();
      loaded.clear();
      dispatch({ type: 'reset' });
    },

    /** The view unmounts: abort the requests in flight. */
    dispose(): void {
      abortAll();
    },
  };
}

export type CustomerDetailsLoader = ReturnType<typeof createCustomerDetailsLoader>;
