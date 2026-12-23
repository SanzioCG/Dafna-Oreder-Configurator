import { describe, expect, it } from 'vitest';
import { BAZIS_ARCHIVE, regenerateApplication } from '../src/index.js';

/**
 * ADR-029 (freeze rule, ADR-011): every released version of every family model has at least one
 * stored application, and each regenerates exactly. NEVER regenerate these files to make a test
 * pass: a diff means applications already sent would no longer reproduce. A new template version
 * gets a new fixture (`<templateId>.<templateVersion>.<case>.json`).
 */
interface Fixture {
  templateId: string;
  templateVersion: string;
  params: Record<string, unknown>;
  expected: unknown;
}

const FIXTURES = Object.entries({
  ...import.meta.glob<Fixture>('./fixtures/applications/modest-*.json', {
    eager: true,
    import: 'default',
  }),
  // CYBER (2026-12-21)
  ...import.meta.glob<Fixture>('./fixtures/applications/cyber-*.json', {
    eager: true,
    import: 'default',
  }),
  // ADR-042 (2026-12-23)
  ...import.meta.glob<Fixture>('./fixtures/applications/tinario-desk*.json', {
    eager: true,
    import: 'default',
  }),
}).map(([path, f]) => [path.split('/').pop()!, f] as const);

describe('ADR-029: the Bazis models are frozen, version by version', () => {
  it('every released version has a stored application', () => {
    const covered = new Set(FIXTURES.map(([, f]) => `${f.templateId}@${f.templateVersion}`));
    const released = Object.entries(BAZIS_ARCHIVE).flatMap(([id, versions]) =>
      Object.keys(versions).map((v) => `${id}@${v}`),
    );
    expect(released.length).toBeGreaterThanOrEqual(45);
    expect(released.filter((v) => !covered.has(v))).toEqual([]);
  });

  it('the file name says what it holds', () => {
    for (const [name, f] of FIXTURES)
      expect(name.startsWith(`${f.templateId}.${f.templateVersion}.`)).toBe(true);
  });

  it.each(FIXTURES)('%s regenerates exactly', (_, f) => {
    const res = regenerateApplication(f.params, f.templateVersion, { templateId: f.templateId });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.draft).toEqual(f.expected);
  });
});
