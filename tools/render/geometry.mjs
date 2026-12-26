// Bundles geometry.tsx (the site's TypeScript) and runs it: node geometry.mjs <job.json> <out.json>
// With --bundle <file> it only writes the bundle, which runs without the site's sources (cloud/),
// and beside it spin.js, the 3D view of the staff page.
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '../../apps/web');
const { build } = createRequire(join(web, 'package.json'))('esbuild');

const dir = mkdtempSync(join(tmpdir(), 'dafna-geometry-'));
try {
  const bundleOnly = process.argv[2] === '--bundle';
  const outfile = bundleOnly ? resolve(process.argv[3]) : join(dir, 'geometry.mjs');
  await build({
    entryPoints: [join(here, 'geometry.tsx')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    logLevel: 'error',
    // the site's packages, one copy of each
    nodePaths: [join(web, 'node_modules')],
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    banner: {
      js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);",
    },
  });
  if (bundleOnly)
    await build({
      entryPoints: [join(here, 'cloud/spin.js')],
      outfile: join(dirname(outfile), 'spin.js'),
      bundle: true,
      minify: true,
      format: 'esm',
      logLevel: 'error',
      nodePaths: [join(web, 'node_modules')],
    });
  else {
    const run = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], {
      stdio: 'inherit',
    });
    process.exitCode = run.status ?? 1;
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
