import { describe, expect, it } from 'vitest';
import { NON_PPN_DEFAULT_BANK, PPN_DEFAULT_BANK } from '../constants';
import { isNarrowedReport, reportBankAccounts } from './reportBankAccounts';

const unfiltered = { q: '', status: 'ALL', ppn: 'all' } as const;
const ppnRow = { ppnEnabled: true };
const nonPpnRow = { ppnEnabled: false };

describe('isNarrowedReport', () => {
  it('counts a search, a payment status or a tax filter, but not the period', () => {
    expect(isNarrowedReport(unfiltered)).toBe(false);
    expect(isNarrowedReport({ ...unfiltered, q: '   ' })).toBe(false);
    expect(isNarrowedReport({ ...unfiltered, q: 'ALPHA' })).toBe(true);
    expect(isNarrowedReport({ ...unfiltered, status: 'PAID' })).toBe(true);
    expect(isNarrowedReport({ ...unfiltered, ppn: 'ppn' })).toBe(true);
    expect(isNarrowedReport({ ...unfiltered, ppn: 'non-ppn' })).toBe(true);
  });
});

describe('reportBankAccounts', () => {
  it('prints no account on a "download semua"', () => {
    expect(reportBankAccounts([ppnRow, nonPpnRow], unfiltered)).toEqual([]);
  });

  it('prints the PPN account for a report of PPN invoices', () => {
    expect(reportBankAccounts([ppnRow, ppnRow], { ...unfiltered, ppn: 'ppn' })).toEqual([
      { label: 'PPN', bank: PPN_DEFAULT_BANK },
    ]);
  });

  it('prints the non-PPN account for a report of non-PPN invoices', () => {
    expect(reportBankAccounts([nonPpnRow], { ...unfiltered, ppn: 'non-ppn' })).toEqual([
      { label: 'Non-PPN', bank: NON_PPN_DEFAULT_BANK },
    ]);
  });

  it('follows the invoices found by a search or status filter, both accounts when mixed', () => {
    expect(reportBankAccounts([ppnRow], { ...unfiltered, q: 'ALPHA' })).toEqual([
      { label: 'PPN', bank: PPN_DEFAULT_BANK },
    ]);
    expect(reportBankAccounts([nonPpnRow, ppnRow], { ...unfiltered, status: 'UNPAID' })).toEqual([
      { label: 'PPN', bank: PPN_DEFAULT_BANK },
      { label: 'Non-PPN', bank: NON_PPN_DEFAULT_BANK },
    ]);
  });

  it('prints no account for an empty report', () => {
    expect(reportBankAccounts([], { ...unfiltered, ppn: 'ppn' })).toEqual([]);
  });
});
