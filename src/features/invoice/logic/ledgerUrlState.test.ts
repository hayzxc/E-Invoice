import { describe, expect, it } from 'vitest';
import {
  parseLedgerUrlState,
  serializeLedgerUrlState,
  type LedgerUrlState,
} from './ledgerUrlState';

const DEFAULT = '2026-12';
const parse = (qs: string) => parseLedgerUrlState(new URLSearchParams(qs), DEFAULT);

describe('parseLedgerUrlState', () => {
  it('uses defaults for an empty query string', () => {
    expect(parse('')).toEqual({ month: '2026-12', ppn: 'all', status: 'ALL', q: '', page: 1 });
  });

  it('falls back to defaults for hand-edited garbage', () => {
    expect(parse('month=2026-13&ppn=x&status=paid&page=abc')).toEqual(parse(''));
    expect(parse('page=0').page).toBe(1);
    expect(parse('page=2.5').page).toBe(1);
    expect(parse('page=-3').page).toBe(1);
  });

  it('reads month=all as every period', () => {
    expect(parse('month=all').month).toBe('');
  });

  it('trims the search and caps it at 80 characters', () => {
    expect(parse('q=%20SJP%20').q).toBe('SJP');
    expect(parse(`q=${'x'.repeat(100)}`).q).toHaveLength(80);
  });

  it('reads valid filters', () => {
    expect(parse('month=2026-11&ppn=non-ppn&status=OVERDUE&q=ALPHA&page=4')).toEqual({
      month: '2026-11',
      ppn: 'non-ppn',
      status: 'OVERDUE',
      q: 'ALPHA',
      page: 4,
    });
  });
});

describe('serializeLedgerUrlState', () => {
  it('round-trips a full state', () => {
    const state = {
      month: '',
      ppn: 'ppn',
      status: 'PARTIAL',
      q: 'SJP 01',
      page: 3,
    } satisfies LedgerUrlState;
    expect(parse(serializeLedgerUrlState(state))).toEqual(state);
  });

  it('omits default values except month', () => {
    expect(serializeLedgerUrlState(parse(''))).toBe('month=2026-12');
  });
});
