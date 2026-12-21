import { describe, expect, it } from 'vitest';
import { darkPhotoWarning, hexLuminance, luminance } from './image';

/** ADR-039: a decor photo much darker than the catalogue colour is flagged on upload */
describe('ADR-039 dark decor photo', () => {
  it('luminance of white and black', () => {
    expect(luminance(255, 255, 255)).toBeCloseTo(1, 5);
    expect(luminance(0, 0, 0)).toBe(0);
    expect(hexLuminance('#ffffff')).toBeCloseTo(1, 5);
    expect(hexLuminance('nope')).toBeNull();
  });

  it('a photo as bright as the colour passes', () => {
    const target = hexLuminance('#3b3c3e')!;
    expect(darkPhotoWarning(target, '#3b3c3e')).toBeNull();
    expect(darkPhotoWarning(target * 0.7, '#3b3c3e')).toBeNull();
  });

  it('a photo well below the colour is warned, with how much darker', () => {
    const target = hexLuminance('#c69661')!;
    const msg = darkPhotoWarning(target * 0.4, '#c69661');
    expect(msg).toContain('60%');
    expect(msg).toContain("to'qroq");
  });

  it('unknown photo or colour: no warning', () => {
    expect(darkPhotoWarning(null, '#c69661')).toBeNull();
    expect(darkPhotoWarning(0.01, 'red')).toBeNull();
  });
});
