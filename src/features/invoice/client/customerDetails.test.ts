import { describe, expect, it, vi } from 'vitest';
import { INITIAL_PAYMENT_STATE } from '../logic/paymentStatus';
import type { PencatatanRow } from '../logic/pencatatan';
import type { PaymentState } from '../schema';
import { SessionExpiredError } from './ledgerApi';
import {
  EMPTY_CUSTOMER_DETAILS,
  createCustomerDetailsLoader,
  customerDetailsReducer,
  type CustomerDetailsAction,
  type CustomerDetailsState,
} from './customerDetails';

function row(id: string, payment: PaymentState = INITIAL_PAYMENT_STATE): PencatatanRow {
  return {
    id,
    templateType: 'fumigation',
    isRevised: false,
    version: 1,
    payment,
    wo: '',
    noSertifikat: '',
    tanggalPelaksanaan: '',
    invoiceNo: id,
    invoiceDate: '2026-12-01',
    customer: 'SJP',
    shipper: '',
    destination: '',
    ket: '',
    count20: 1,
    count40: 0,
    countLcl: 0,
    noContainer: '',
    tbk: '',
    ppnEnabled: false,
    fees: {},
    ppnAmount: 0,
    pphAmount: 0,
    grandTotal: 1000,
  };
}

const PAID: PaymentState = {
  paymentStatus: 'PAID',
  partialPaidAt: null,
  paidAt: '2026-12-05T08:30:00.000Z',
  paymentVersion: 1,
};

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

/** A loader wired to a reducer-backed store, as the view wires it to useReducer. */
function setup() {
  let state: CustomerDetailsState = EMPTY_CUSTOMER_DETAILS;
  const requests: Array<{
    customerKey: string;
    signal: AbortSignal;
    answer: ReturnType<typeof deferred<PencatatanRow[]>>;
  }> = [];
  const fetchDetail = vi.fn((customerKey: string, signal: AbortSignal) => {
    const answer = deferred<PencatatanRow[]>();
    requests.push({ customerKey, signal, answer });
    return answer.promise;
  });
  const dispatch = (action: CustomerDetailsAction) => {
    state = customerDetailsReducer(state, action);
  };
  const onSessionExpired = vi.fn();
  const loader = createCustomerDetailsLoader({
    fetchDetail,
    dispatch,
    onSessionExpired,
  });
  return { loader, fetchDetail, requests, onSessionExpired, state: () => state, dispatch };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('customer detail loading', () => {
  it('loads a customer only when it is opened, showing a loading state meanwhile', async () => {
    const { loader, requests, state } = setup();

    loader.load('sjp');

    expect(requests.map((r) => r.customerKey)).toEqual(['sjp']);
    expect(state().get('sjp')).toEqual({ status: 'loading' });

    requests[0]?.answer.resolve([row('a'), row('b')]);
    await flush();

    expect(state().get('sjp')).toEqual({ status: 'loaded', rows: [row('a'), row('b')] });
  });

  it('serves a reopened customer from the cache without a second request', async () => {
    const { loader, fetchDetail, requests } = setup();

    loader.load('sjp');
    requests[0]?.answer.resolve([row('a')]);
    await flush();
    loader.load('sjp');
    loader.load('sjp');

    expect(fetchDetail).toHaveBeenCalledTimes(1);
  });

  it('does not start a second request while the first is still loading', () => {
    const { loader, fetchDetail } = setup();

    loader.load('sjp');
    loader.load('sjp');

    expect(fetchDetail).toHaveBeenCalledTimes(1);
  });

  it('aborts requests and empties the cache when the filters change', async () => {
    const { loader, requests, state, fetchDetail } = setup();

    loader.load('sjp');
    loader.load('mip');
    requests[1]?.answer.resolve([row('m')]);
    await flush();
    loader.reset();

    expect(requests[0]?.signal.aborted).toBe(true);
    expect(state().size).toBe(0);

    // The answer of the aborted request arrives late and must not refill the new filter's cache.
    requests[0]?.answer.resolve([row('stale')]);
    await flush();
    expect(state().size).toBe(0);

    loader.load('mip');
    expect(fetchDetail).toHaveBeenCalledTimes(3);
  });

  it('loads an opened customer again right after a reset, before the view re-renders', async () => {
    // React applies a dispatch on the next render: until then the view still reads the old state.
    let rendered: CustomerDetailsState = EMPTY_CUSTOMER_DETAILS;
    let next: CustomerDetailsState = EMPTY_CUSTOMER_DETAILS;
    const render = () => {
      rendered = next;
    };
    const answers: Array<ReturnType<typeof deferred<PencatatanRow[]>>> = [];
    const fetchDetail = vi.fn(() => {
      const answer = deferred<PencatatanRow[]>();
      answers.push(answer);
      return answer.promise;
    });
    const loader = createCustomerDetailsLoader({
      fetchDetail,
      dispatch: (action) => {
        next = customerDetailsReducer(next, action);
      },
      onSessionExpired: vi.fn(),
    });

    loader.load('sjp');
    answers[0]?.resolve([row('a')]);
    await flush();
    render();
    expect(rendered.get('sjp')).toEqual({ status: 'loaded', rows: [row('a')] });

    // A reload: the cache is dropped and the open customer is asked for again in the same tick.
    loader.reset();
    loader.load('sjp');
    render();

    expect(fetchDetail).toHaveBeenCalledTimes(2);
    expect(rendered.get('sjp')).toEqual({ status: 'loading' });
  });

  it('records a failure and lets the admin retry', async () => {
    const { loader, requests, state, fetchDetail } = setup();

    loader.load('sjp');
    requests[0]?.answer.reject(new Error('Gagal memuat detail invoice customer.'));
    await flush();

    expect(state().get('sjp')).toEqual({
      status: 'failed',
      message: 'Gagal memuat detail invoice customer.',
    });

    loader.load('sjp');
    expect(fetchDetail).toHaveBeenCalledTimes(2);
  });

  it('reports an ended session instead of a failure', async () => {
    const { loader, requests, state, onSessionExpired } = setup();

    loader.load('sjp');
    requests[0]?.answer.reject(new SessionExpiredError());
    await flush();

    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(state().has('sjp')).toBe(false);
  });
});

describe('customerDetailsReducer after a payment status change', () => {
  function loaded(rows: PencatatanRow[]): CustomerDetailsState {
    return customerDetailsReducer(EMPTY_CUSTOMER_DETAILS, {
      type: 'loaded',
      customerKey: 'sjp',
      rows,
    });
  }

  it('updates the cached row when the status still matches the filter', () => {
    const next = customerDetailsReducer(loaded([row('a'), row('b')]), {
      type: 'paymentChanged',
      id: 'a',
      payment: PAID,
      statusFilter: 'ALL',
    });

    expect(next.get('sjp')).toEqual({ status: 'loaded', rows: [row('a', PAID), row('b')] });
  });

  it('drops the cached row that no longer matches the status filter', () => {
    const next = customerDetailsReducer(loaded([row('a'), row('b')]), {
      type: 'paymentChanged',
      id: 'a',
      payment: PAID,
      statusFilter: 'UNPAID',
    });

    expect(next.get('sjp')).toEqual({ status: 'loaded', rows: [row('b')] });
  });

  it('keeps a newer payment already in the cache over an older answer', () => {
    const newer: PaymentState = { ...PAID, paymentVersion: 3 };
    const next = customerDetailsReducer(loaded([row('a', newer)]), {
      type: 'paymentChanged',
      id: 'a',
      payment: PAID,
      statusFilter: 'ALL',
    });

    expect(next.get('sjp')).toEqual({ status: 'loaded', rows: [row('a', newer)] });
  });

  it('replaces a patched row, for edits of customer, KET or TBK', () => {
    const edited = { ...row('a'), tbk: 'Lunas' };
    const next = customerDetailsReducer(loaded([row('a')]), { type: 'rowChanged', row: edited });

    expect(next.get('sjp')).toEqual({ status: 'loaded', rows: [edited] });
  });

  it('removes a deleted invoice from the cache', () => {
    const next = customerDetailsReducer(loaded([row('a'), row('b')]), {
      type: 'rowRemoved',
      id: 'a',
    });

    expect(next.get('sjp')).toEqual({ status: 'loaded', rows: [row('b')] });
  });
});
