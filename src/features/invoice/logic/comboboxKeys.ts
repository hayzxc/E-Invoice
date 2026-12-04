export type ComboboxKeyState = {
  open: boolean;
  highlightedIndex: number;
  optionCount: number;
};

export type ComboboxKeyAction =
  | { type: 'highlight'; index: number }
  | { type: 'select'; index: number }
  | { type: 'close' }
  | { type: 'ignore' };

/**
 * Keyboard behaviour of a suggestion list attached to a text field. "ignore" leaves the key to
 * the field itself, so Enter still inserts a line break in a multiline field unless the admin
 * explicitly highlighted a suggestion first.
 */
export function resolveComboboxKey(key: string, state: ComboboxKeyState): ComboboxKeyAction {
  const { open, highlightedIndex, optionCount } = state;
  if (!open || optionCount === 0) {
    return { type: 'ignore' };
  }
  switch (key) {
    case 'ArrowDown':
      return { type: 'highlight', index: (highlightedIndex + 1) % optionCount };
    case 'ArrowUp':
      return {
        type: 'highlight',
        index: highlightedIndex <= 0 ? optionCount - 1 : highlightedIndex - 1,
      };
    case 'Enter':
      return highlightedIndex >= 0 && highlightedIndex < optionCount
        ? { type: 'select', index: highlightedIndex }
        : { type: 'ignore' };
    case 'Escape':
      return { type: 'close' };
    default:
      return { type: 'ignore' };
  }
}
