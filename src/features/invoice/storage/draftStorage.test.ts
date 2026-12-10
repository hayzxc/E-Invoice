import { describe, expect, it } from 'vitest';
import { ALPHA_AGRO_SAMPLE } from '../samples';
import { storedDraftSchema } from './draftStorage';

describe('storedDraftSchema', () => {
  it('keeps the identity number of a stored or reloaded invoice', () => {
    const parsed = storedDraftSchema.parse({ ...ALPHA_AGRO_SAMPLE, identityNumber: 'CUST-01' });
    expect(parsed.identityNumber).toBe('CUST-01');
  });

  it('still accepts an invoice saved before the identity number existed', () => {
    const { identityNumber: _unused, ...legacy } = { ...ALPHA_AGRO_SAMPLE, identityNumber: '' };
    expect(storedDraftSchema.safeParse(legacy).success).toBe(true);
  });
});
