import { NON_PPN_DEFAULT_BANK, PPN_DEFAULT_BANK } from '../constants';
import type { BankInfo } from '../types';
import type { LedgerFilters } from './ledgerUrlState';
import type { PencatatanRow } from './pencatatan';

/** A bank account printed under the totals of the PDF report. */
export type ReportBankAccount = { label: 'PPN' | 'Non-PPN'; bank: BankInfo };

/**
 * Whether the report was narrowed by a search, a payment status or a tax filter. The period does
 * not count: a report of every invoice of a month is still a "download semua".
 */
export function isNarrowedReport(filters: Pick<LedgerFilters, 'q' | 'status' | 'ppn'>): boolean {
  return filters.q.trim() !== '' || filters.status !== 'ALL' || filters.ppn !== 'all';
}

/**
 * The accounts a narrowed report asks payment into, chosen from the invoices it holds: the PPN
 * account for PPN invoices, the non-PPN account for the others, both when the report mixes them.
 * An unfiltered or empty report prints none.
 */
export function reportBankAccounts(
  rows: ReadonlyArray<Pick<PencatatanRow, 'ppnEnabled'>>,
  filters: Pick<LedgerFilters, 'q' | 'status' | 'ppn'>,
): ReportBankAccount[] {
  if (!isNarrowedReport(filters)) return [];
  const accounts: ReportBankAccount[] = [];
  if (rows.some((row) => row.ppnEnabled)) {
    accounts.push({ label: 'PPN', bank: { ...PPN_DEFAULT_BANK } });
  }
  if (rows.some((row) => !row.ppnEnabled)) {
    accounts.push({ label: 'Non-PPN', bank: { ...NON_PPN_DEFAULT_BANK } });
  }
  return accounts;
}
