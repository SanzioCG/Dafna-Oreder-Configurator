import { describe, expect, it } from 'vitest';
import { translate } from './translate';

describe('Figma B7 (2026-12-05): a count in its plural form', () => {
  it('Russian: 1 размер, 3 размера, 240 размеров, 21 размер; Uzbek has one form', () => {
    expect(translate('ru', 'start.sizes', { count: 1 })).toBe('1 размер');
    expect(translate('ru', 'start.sizes', { count: 3 })).toBe('3 размера');
    expect(translate('ru', 'start.sizes', { count: 240 })).toBe('240 размеров');
    expect(translate('ru', 'start.sizes', { count: 21 })).toBe('21 размер');
    expect(translate('uz', 'start.sizes', { count: 240 })).toBe("240 xil o'lcham");
  });

  it('a key without plural forms and a non-numeric count are unchanged', () => {
    expect(translate('ru', 'start.models', { count: 4 })).toBe('Готовых моделей: 4');
    expect(translate('ru', 'start.sizes', { count: '7' })).toBe('7 размера');
  });
});
