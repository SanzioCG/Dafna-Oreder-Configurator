import {
  currentCatalog,
  defaultParams,
  FAMILY_MODELS,
  generate,
  wardrobeTemplate,
} from '@dafna/engine';
import { translate } from '../i18n/translate';
import { describe, expect, it } from 'vitest';
import { submitApplication } from './api';
import { validateContact } from './contact';
import {
  formatPhone,
  formatPhoneDigits,
  isValidPhone,
  normalizePhoneDigits,
  phoneE164,
} from './phone';
import { summarizeParams, summarizeResult } from './summary';

describe('phone (+998 + 9 digits)', () => {
  it('formats as "+998 90 123 45 67", partially while typing', () => {
    expect(formatPhone('901234567')).toBe('+998 90 123 45 67');
    expect(formatPhoneDigits('9012')).toBe('90 12');
    expect(formatPhoneDigits('')).toBe('');
    expect(formatPhone('')).toBe('+998');
    expect(phoneE164('901234567')).toBe('+998901234567');
  });

  it('keeps digits only, max 9; a pasted country code is dropped', () => {
    expect(normalizePhoneDigits('90-123 45 67')).toBe('901234567');
    expect(normalizePhoneDigits('+998 90 123 45 67')).toBe('901234567');
    expect(normalizePhoneDigits('9012345678')).toBe('901234567');
    expect(isValidPhone('901234567')).toBe(true);
    expect(isValidPhone('90123456')).toBe(false);
  });
});

describe('contact validation', () => {
  const ok = { firstName: 'Aziz', lastName: '', phone: '901234567', consent: true };
  it('valid: Latin, Uzbek apostrophes, Cyrillic, hyphen', () => {
    expect(validateContact(ok)).toEqual({});
    expect(validateContact({ ...ok, firstName: 'Oʻktam', lastName: 'Gʻulomov' })).toEqual({});
    expect(validateContact({ ...ok, firstName: 'Ўткир', lastName: 'Анна-Мария' })).toEqual({});
  });
  it('errors in form order', () => {
    expect(validateContact({ firstName: ' ', lastName: '1', phone: '', consent: false })).toEqual({
      firstName: 'required',
      lastName: 'invalid',
      phone: 'required',
      consent: 'required',
    });
    expect(validateContact({ ...ok, firstName: 'A'.repeat(51) }).firstName).toBe('invalid');
    expect(validateContact({ ...ok, phone: '9012' }).phone).toBe('invalid');
  });
});

describe('decor names are never translated', () => {
  it('every catalog 1.0.0 decor has the same name in uz and ru', () => {
    for (const m of currentCatalog.materials.filter((x) => x.customerVisible)) {
      expect(translate('uz', m.decorName), m.id).toBe(translate('ru', m.decorName));
      expect(translate('uz', m.decorName), m.id).not.toBe(m.decorName); // key exists
    }
  });
});

describe('lead summary', () => {
  it('default wardrobe: sizes, decors, sections and doors in uz / ru', () => {
    const uz = summarizeParams(defaultParams(wardrobeTemplate), 'uz');
    expect(uz.sizeMm).toBe('1500 × 600 × 2100');
    expect(uz.sizeCm).toBe('150 × 60 × 210 sm');
    // decor names are catalog names, the same in uz and ru (never translated)
    expect(uz.corpus).toBe('Белый шагрень');
    expect(uz.door).toBe('Белый шагрень');
    expect(uz.sections).toMatch(/^2 ta qism: 1\) .+; 2\) .+$/);
    expect(uz.doors).toMatch(/^1\) .+; 2\) .+$/);
    const ru = summarizeParams(defaultParams(wardrobeTemplate), 'ru');
    expect(ru.sizeCm).toBe('150 × 60 × 210 см');
  });
  it('no doors -> door null', () => {
    const s = summarizeParams({ ...defaultParams(wardrobeTemplate), doors: 'none' }, 'uz');
    expect(s.door).toBeNull();
  });
  it('a MODEST cabinet: what each compartment holds, the shelves only while there are some', () => {
    const t = FAMILY_MODELS.find((m) => m.templateId === 'modest-wardrobe')!;
    const line = (p: Record<string, unknown>, lang: 'uz' | 'ru' = 'uz') => {
      const params = { ...defaultParams(t), width: 1000, ...p };
      return summarizeResult(params, generate(t, params), lang, t).sections;
    };
    expect(line({})).toBe('Ichki: 1) Uzun kiyimlar; 2) Uzun kiyimlar');
    expect(line({ interior2: 'shelves', shelves: 5 })).toBe(
      'Ichki: 1) Uzun kiyimlar; 2) Javonlar · Polkalar soni: 5',
    );
    // short clothes keep their own shelves: no count (it is the "Javonlar" compartment's)
    expect(line({ interior1: 'short_hang' }, 'ru')).toBe(
      'Внутри: 1) Короткая одежда + полки; 2) Длинная одежда',
    );
    expect(line({ width: 500 })).toBe('Ichki: Uzun kiyimlar');
  });
});

describe('submit client', () => {
  it('times out after the given time with a typed outcome, never throws', async () => {
    const never = ((_u: string, init: RequestInit) =>
      new Promise((_r, reject) =>
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted'))),
      )) as unknown as typeof fetch;
    const body = {
      idempotencyKey: 'k-0123456789abcdef',
      params: {},
      contact: { firstName: 'A', phone: '901234567', consent: true },
      lang: 'uz' as const,
    };
    expect(await submitApplication(body, never, 20)).toEqual({ ok: false, code: 'timeout' });
    const bad = (async () => new Response('<html>', { status: 502 })) as unknown as typeof fetch;
    expect(await submitApplication(body, bad)).toEqual({ ok: false, code: 'storage_failed' });
  });
});
