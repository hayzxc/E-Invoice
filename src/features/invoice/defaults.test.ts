import { describe, expect, it } from 'vitest';
import { NON_PPN_DEFAULT_BANK, PPN_DEFAULT_BANK } from './constants';
import {
  createDefaultSettings,
  createEmptyDraft,
  createEmptyPalletsDraft,
  resolveBankOnTaxChange,
} from './defaults';

describe('tax-based bank defaults', () => {
  const settings = createDefaultSettings();

  it('uses Juniardi Permana bank for Non-PPN fumigation draft', () => {
    const draft = createEmptyDraft(settings);
    expect(draft.ppnEnabled).toBe(false);
    expect(draft.bank).toEqual(NON_PPN_DEFAULT_BANK);
  });

  it('uses PT. PRANA ARGENTUM bank for PPN pallets draft', () => {
    const draft = createEmptyPalletsDraft(settings);
    expect(draft.ppnEnabled).toBe(true);
    expect(draft.bank).toEqual(PPN_DEFAULT_BANK);
  });

  it('switches between preset banks when PPN toggles', () => {
    expect(resolveBankOnTaxChange(NON_PPN_DEFAULT_BANK, true)).toEqual(PPN_DEFAULT_BANK);
    expect(resolveBankOnTaxChange(PPN_DEFAULT_BANK, false)).toEqual(NON_PPN_DEFAULT_BANK);
  });

  it('preserves a custom manual bank account when PPN toggles', () => {
    const customBank = {
      bankName: 'Bank Mandiri',
      accountName: 'Custom Account',
      accountNumber: '1234567890',
    };
    expect(resolveBankOnTaxChange(customBank, true)).toBe(customBank);
    expect(resolveBankOnTaxChange(customBank, false)).toBe(customBank);
  });
});
