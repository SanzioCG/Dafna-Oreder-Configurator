import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOT_FOUND_HTML } from './notFoundPage';

describe('ADR-034: one 404 page for unknown addresses and bad QR links', () => {
  it('server/notFoundPage.ts is public/404.html (run `node scripts/build-404.mjs`)', () => {
    const html = readFileSync(join(__dirname, '../public/404.html'), 'utf8').replace(/\r\n/g, '\n');
    expect(NOT_FOUND_HTML).toBe(html);
  });

  it('every file the page loads is in public/', () => {
    const urls = [...NOT_FOUND_HTML.matchAll(/(?:src|href)="?\(?(\/[\w./-]+\.(?:svg|woff2|png))/g)]
      .map((m) => m[1] ?? '')
      .concat([...NOT_FOUND_HTML.matchAll(/url\((\/[\w./-]+)\)/g)].map((m) => m[1] ?? ''));
    expect(urls.length).toBeGreaterThan(8);
    for (const url of urls)
      expect(() => readFileSync(join(__dirname, '../public', url))).not.toThrow();
  });
});
