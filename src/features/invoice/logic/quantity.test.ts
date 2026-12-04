import { describe, expect, it } from 'vitest';

import {
  formatQuantityInput,
  formatQuantityText,
  parseQuantityInput,
  sanitizeQuantityText,
} from './quantity';

describe('sanitizeQuantityText', () => {
  it.each([
    ['3.981,5', '3.981,5'],
    ['12a3', '123'],
    ['1,2,3', '1,23'],
    ['0,12345', '0,123'],
    ['3981,', '3981,'],
    ['', ''],
  ])('sanitizes %j to %j', (raw, expected) => {
    expect(sanitizeQuantityText(raw)).toBe(expected);
  });
});

describe('parseQuantityInput', () => {
  it.each([
    ['3.981', 3981],
    ['3981,5', 3981.5],
    ['3.981,5', 3981.5],
    ['6,9', 6.9],
    ['0,25', 0.25],
    ['1.000.000', 1000000],
    ['3981,', 3981],
  ])('parses %j to %j', (text, expected) => {
    expect(parseQuantityInput(text)).toBe(expected);
  });

  it.each([[''], ['0'], ['0,0'], [','], ['0,1234'], ['abc'], ['1,2,3']])(
    'returns null for %j',
    (text) => {
      expect(parseQuantityInput(text)).toBeNull();
    },
  );
});

describe('formatQuantityInput', () => {
  it.each([
    [3981.5, '3.981,5'],
    [6.9, '6,9'],
    [1, '1'],
    [1000000, '1.000.000'],
    [25.125, '25,125'],
  ])('formats %j as %j', (value, expected) => {
    expect(formatQuantityInput(value)).toBe(expected);
  });

  it('round-trips through parseQuantityInput', () => {
    for (const v of [3981.5, 6.9, 1, 1000000, 25.125, 0.25]) {
      expect(parseQuantityInput(formatQuantityInput(v))).toBe(v);
    }
  });
});

describe('formatQuantityText', () => {
  it.each([
    [3981.5, '3981.5'],
    [6.9, '6.9'],
    [0.25, '0.25'],
    [25.125, '25.125'],
    [1, '1'],
    [100, '100'],
    [0.1 + 0.2, '0.3'],
  ])('formats %j as %j', (value, expected) => {
    expect(formatQuantityText(value)).toBe(expected);
  });
});
