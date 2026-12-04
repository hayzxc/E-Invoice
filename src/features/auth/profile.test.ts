import { describe, expect, it } from 'vitest';
import { autoInitials, effectivePreparerInitials, preparerInitialsInputSchema } from './profile';

describe('autoInitials', () => {
  it('takes the first two letters in lowercase', () => {
    expect(autoInitials('eva')).toBe('ev');
    expect(autoInitials('Hari')).toBe('ha');
  });

  it('handles a one-letter username', () => {
    expect(autoInitials('x')).toBe('x');
  });
});

describe('effectivePreparerInitials', () => {
  it('prefers the saved value', () => {
    expect(effectivePreparerInitials('hr', 'hari')).toBe('hr');
  });

  it('falls back to the username', () => {
    expect(effectivePreparerInitials(null, 'dila')).toBe('di');
  });
});

describe('preparerInitialsInputSchema', () => {
  it('trims', () => {
    expect(preparerInitialsInputSchema.parse({ preparerInitials: ' dl ' })).toEqual({
      preparerInitials: 'dl',
    });
  });

  it('maps blank to null', () => {
    expect(preparerInitialsInputSchema.parse({ preparerInitials: '   ' })).toEqual({
      preparerInitials: null,
    });
  });

  it('rejects more than 10 chars', () => {
    const result = preparerInitialsInputSchema.safeParse({ preparerInitials: 'abcdefghijk' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Inisial maksimal 10 karakter');
  });
});
