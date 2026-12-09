/**
 * ADR-029: prints the assembly-link key the server derived from the Google service-account
 * private key before ASSEMBLY_LINK_SECRET existed. Put the printed value into the Vercel env var
 * ASSEMBLY_LINK_SECRET and every QR link already given to a customer keeps working, even after
 * the service-account key is rotated. Run it on your own computer only; the value is a secret
 * (never paste it into a chat, a ticket or the repo).
 *
 *   node scripts/legacy-link-secret.mjs path/to/service-account.json
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** the same derivation as server/assemblyLink.ts linkSecretFrom (+ sheets.ts key parsing) */
export function legacyLinkSecret(serviceAccountJson) {
  const account = JSON.parse(serviceAccountJson);
  if (typeof account.private_key !== 'string') throw new Error('no private_key in the JSON');
  const key = account.private_key.replace(/\\n/g, '\n');
  return createHash('sha256').update(`dafna-assembly-link:${key}`).digest('base64');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: node scripts/legacy-link-secret.mjs path/to/service-account.json');
    process.exit(2);
  }
  process.stdout.write(`${legacyLinkSecret(readFileSync(file, 'utf8'))}\n`);
}
