import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// `Requests.tsx` beside `requests.ts`: Linux builds it, on Windows both imports are one file
it('no two modules of a folder differ by case only', () => {
  const src = join(__dirname);
  const seen = new Map<string, string>();
  const twins: string[] = [];
  for (const f of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(f)) continue;
    const key = f.toLowerCase().replace(/\.tsx?$/, '');
    const other = seen.get(key);
    if (other) twins.push(`${other} = ${f}`);
    seen.set(key, f);
  }
  expect(twins).toEqual([]);
});
