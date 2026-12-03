import { describe, expect, it } from 'vitest';
import { resolveComboboxKey } from './comboboxKeys';

const open = { open: true, highlightedIndex: -1, optionCount: 3 };

describe('resolveComboboxKey', () => {
  it('moves the highlight down and wraps to the first option', () => {
    expect(resolveComboboxKey('ArrowDown', open)).toEqual({ type: 'highlight', index: 0 });
    expect(resolveComboboxKey('ArrowDown', { ...open, highlightedIndex: 2 })).toEqual({
      type: 'highlight',
      index: 0,
    });
  });

  it('moves the highlight up and wraps to the last option', () => {
    expect(resolveComboboxKey('ArrowUp', open)).toEqual({ type: 'highlight', index: 2 });
    expect(resolveComboboxKey('ArrowUp', { ...open, highlightedIndex: 2 })).toEqual({
      type: 'highlight',
      index: 1,
    });
  });

  it('selects with Enter only when an option is highlighted', () => {
    expect(resolveComboboxKey('Enter', { ...open, highlightedIndex: 1 })).toEqual({
      type: 'select',
      index: 1,
    });
    expect(resolveComboboxKey('Enter', open)).toEqual({ type: 'ignore' });
  });

  it('closes the suggestions with Escape', () => {
    expect(resolveComboboxKey('Escape', open)).toEqual({ type: 'close' });
  });

  it('leaves every key to the field while no suggestion is shown', () => {
    for (const state of [
      { open: false, highlightedIndex: 1, optionCount: 3 },
      { open: true, highlightedIndex: -1, optionCount: 0 },
    ]) {
      for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape']) {
        expect(resolveComboboxKey(key, state)).toEqual({ type: 'ignore' });
      }
    }
  });

  it('ignores a highlight left over from a longer list', () => {
    expect(resolveComboboxKey('Enter', { ...open, highlightedIndex: 5 })).toEqual({
      type: 'ignore',
    });
  });
});
