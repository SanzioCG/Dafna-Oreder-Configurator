import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain .mjs script (no types)
import { legacyLinkSecret } from '../scripts/legacy-link-secret.mjs';
import { assemblyPath, handleAssembly, linkSecretFrom } from './assemblyLink';
import {
  linkSecretFromEnv,
  missingEnv,
  olderLinkSecretsFromEnv,
  sessionSecretFromEnv,
} from './config';
import { MemoryLeadStore } from './memory';
import { sessionSecretFrom } from './staffAuth';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const saJson = (key = pem) =>
  JSON.stringify({ client_email: 'k@t.iam.gserviceaccount.com', private_key: key });
const base = {
  TELEGRAM_BOT_TOKEN: 't',
  TELEGRAM_CHAT_ID: '1',
  GOOGLE_SERVICE_ACCOUNT_JSON: saJson(),
  GOOGLE_SHEET_ID: 'S',
};
const OWN_LINK = 'L'.repeat(40);
const OWN_SESSION = 'S'.repeat(40);

describe('ADR-029: dedicated secrets, the service-account key no longer signs anything new', () => {
  it('without the new env vars nothing changes (the keys derived from the private key)', () => {
    expect(linkSecretFromEnv(base)).toBe(linkSecretFrom(pem));
    expect(olderLinkSecretsFromEnv(base)).toEqual([]);
    expect(sessionSecretFromEnv(base)).toBe(sessionSecretFrom(pem));
  });

  it('with them set, new links and sessions use them; the old links stay valid', () => {
    const env = { ...base, ASSEMBLY_LINK_SECRET: OWN_LINK, SESSION_SECRET: OWN_SESSION };
    expect(linkSecretFromEnv(env)).toBe(OWN_LINK);
    expect(olderLinkSecretsFromEnv(env)).toEqual([linkSecretFrom(pem)]);
    expect(sessionSecretFromEnv(env)).toBe(OWN_SESSION);
    expect(missingEnv(env)).toEqual([]);
  });

  it('a too short value is never used (and never stops applications); only its name is logged', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const env = { ...base, ASSEMBLY_LINK_SECRET: 'pw-xyz-123', SESSION_SECRET: 'pw-xyz-123' };
    expect(linkSecretFromEnv(env)).toBe(linkSecretFrom(pem));
    expect(sessionSecretFromEnv(env)).toBe(sessionSecretFrom(pem));
    expect(missingEnv(env)).toEqual([]);
    expect(log.mock.calls.flat().join(' ')).toContain('ASSEMBLY_LINK_SECRET');
    expect(log.mock.calls.flat().join(' ')).not.toContain('pw-xyz-123');
    log.mockRestore();
  });

  it('a QR link printed before the switch works with both keys, and after the key rotation', async () => {
    const store = new MemoryLeadStore();
    await store.append({ id: 'DFN-261113-AB12' } as never);
    const oldLink = assemblyPath('DFN-261113-AB12', linkSecretFrom(pem));
    const newLink = assemblyPath('DFN-261113-AB12', OWN_LINK);
    const status = async (path: string, env: Record<string, string>) =>
      (
        await handleAssembly(new Request(`http://x${path}`), {
          store,
          secret: linkSecretFromEnv(env),
          olderSecrets: olderLinkSecretsFromEnv(env),
        })
      ).status;
    // the stored row is not a full application: a valid token reaches the lookup (404 there),
    // a wrong one is refused before it; both are told apart by the store being asked
    const asked = vi.spyOn(store, 'findById');
    const env = { ...base, ASSEMBLY_LINK_SECRET: OWN_LINK };
    await status(oldLink, env);
    await status(newLink, env);
    expect(asked).toHaveBeenCalledTimes(2);

    // the service-account key rotated: links made with ASSEMBLY_LINK_SECRET still open,
    // the derived (old) key is simply gone
    const { privateKey: next } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const rotated = {
      ...env,
      GOOGLE_SERVICE_ACCOUNT_JSON: saJson(next.export({ type: 'pkcs8', format: 'pem' }).toString()),
    };
    await status(newLink, rotated);
    expect(asked).toHaveBeenCalledTimes(3);
    expect(await status(oldLink, rotated)).toBe(404);
    expect(asked).toHaveBeenCalledTimes(3);
  });

  it('the helper script prints exactly the derived key (so it can become ASSEMBLY_LINK_SECRET)', () => {
    expect(legacyLinkSecret(saJson())).toBe(linkSecretFrom(pem));
    // the key as Vercel often stores it: escaped newlines
    expect(legacyLinkSecret(saJson(pem.replace(/\n/g, '\\n')))).toBe(linkSecretFrom(pem));
    expect(legacyLinkSecret(saJson()).length).toBeGreaterThanOrEqual(32);
  });
});
