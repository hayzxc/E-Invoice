import { describe, expect, it } from 'vitest';
import { createDefaultSettings, createEmptyDraft } from '../defaults';
import { withAccountInitials } from './accountInitials';

const emptyDraft = () => ({ ...createEmptyDraft(createDefaultSettings()), preparerInitials: 'ev' });

describe('withAccountInitials', () => {
  it("gives a blank stored draft the signed-in user's initials", () => {
    expect(withAccountInitials(emptyDraft(), 'hr').preparerInitials).toBe('hr');
  });

  it('keeps the initials of a draft that already has content', () => {
    const draft = { ...emptyDraft(), referenceNumber: 'REF-1' };
    expect(withAccountInitials(draft, 'hr')).toBe(draft);
  });
});
