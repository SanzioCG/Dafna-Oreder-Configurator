import type { Lang } from '../i18n/translate';
import type { ViewGeometry } from '../state/useConfigurator';

/** ADR-051: what GET /api/assembly?…&view=1 answers: the ordered product, nothing personal */
export interface SharedModel {
  lang: Lang;
  name: string;
  /** "800 × 400 × 1830" */
  sizeMm: string;
  view: ViewGeometry;
}

/** The ordered product behind the page's own link; null = the link is wrong. Throws when offline. */
export async function loadSharedModel(
  search: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SharedModel | null> {
  const from = new URLSearchParams(search);
  // ADR-052: a sample of the test mode carries the product in the link instead of an ID
  const sample = from.get('s');
  const query = new URLSearchParams({
    ...(sample ? { s: sample } : { id: from.get('id') ?? '' }),
    t: from.get('t') ?? '',
    view: '1',
  });
  const res = await fetchImpl(`/api/assembly?${query}`, { signal: AbortSignal.timeout(20_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`model ${res.status}`);
  return (await res.json()) as SharedModel;
}
