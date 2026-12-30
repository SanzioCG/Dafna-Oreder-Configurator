import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/**
 * ADR-057: a collection's Bazis files. The photo store (blob.ts) is public to whoever has an
 * address, and a construction file is not for everyone: it is encrypted here (AES-256-GCM) before
 * it is stored and opened again only for signed-in staff. The key comes from the site's own secret;
 * `secrets[0]` closes, every one of them opens (a changed secret keeps the old files readable).
 */
export interface FileStore {
  put(body: ArrayBuffer): Promise<string>;
  /** null = not there, or not ours */
  get(url: string): Promise<Uint8Array | null>;
}

/** Vercel takes a request of 4.5 MB at most; the page compresses a file before it sends it */
export const FILE_MAX_BYTES = 4 * 1024 * 1024;
/** what a constructor or a supplier may send */
export const FILE_TYPES = /\.(b3d|bmf|frw|pdf|dwg|dxf|step|stp|obj|glb|fbx|zip)$/i;

const keyOf = (secret: string) =>
  Buffer.from(hkdfSync('sha256', secret, '', 'dafna-collection-files', 32));

export function seal(body: Uint8Array, secret: string): Uint8Array {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyOf(secret), iv);
  const data = Buffer.concat([c.update(body), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]);
}

export function unseal(sealed: Uint8Array, secrets: string[]): Uint8Array | null {
  if (sealed.length < 28) return null;
  for (const secret of secrets) {
    try {
      const d = createDecipheriv('aes-256-gcm', keyOf(secret), sealed.subarray(0, 12));
      d.setAuthTag(sealed.subarray(12, 28));
      return Buffer.concat([d.update(sealed.subarray(28)), d.final()]);
    } catch {
      // another key
    }
  }
  return null;
}

export function sealedFiles(
  put: ((name: string, body: ArrayBuffer, contentType: string) => Promise<string>) | undefined,
  secrets: string[],
  fetchImpl: typeof fetch = fetch,
): FileStore | undefined {
  if (!put || !secrets[0]) return undefined;
  return {
    put: (body) => {
      const s = seal(new Uint8Array(body), secrets[0]!);
      return put('collections/file.bin', new Uint8Array(s).buffer, 'application/octet-stream');
    },
    get: async (url) => {
      const res = await fetchImpl(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
      });
      return res.ok ? unseal(new Uint8Array(await res.arrayBuffer()), secrets) : null;
    },
  };
}
