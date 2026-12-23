import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ColorField, normalizeHex } from './ColorField';

afterEach(cleanup);

/** a board colour can be typed or pasted as a hex code (founder 2026-12-23: colours did not stick) */
describe('board colour as hex text', () => {
  it('reads the usual ways a code is written', () => {
    expect(normalizeHex('#69615E')).toBe('#69615e');
    expect(normalizeHex(' 393d3c ')).toBe('#393d3c');
    expect(normalizeHex('#abc')).toBe('#aabbcc');
    expect(normalizeHex('#69615')).toBeNull();
    expect(normalizeHex('qora')).toBeNull();
  });

  it('a whole code reaches the material; a half-typed one does not', () => {
    const got: string[] = [];
    render(<ColorField value="#c8b49a" onChange={(h) => got.push(h)} testId="hex" />);
    const input = screen.getByTestId('hex');
    fireEvent.change(input, { target: { value: '#6961' } });
    expect(got).toEqual([]);
    expect(input.className).toContain('bad');
    fireEvent.change(input, { target: { value: '#69615E' } });
    expect(got).toEqual(['#69615e']);
  });
});
