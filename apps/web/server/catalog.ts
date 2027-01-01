import {
  EMPTY_EXTENSION,
  FAMILY_MODELS,
  MAX_SIZE_VALUES,
  allMaterials,
  applyCatalogExtension,
  canReplace,
  modelHardwareRefs,
  type CollectionProject,
  isFittingKind,
  type ReplaceItem,
  getMaterial,
  b2bHardware,
  hardwareV1,
  decorThickness,
  isDecorBoard,
  sizesWithin,
  toMaterial,
  type CollectionSettings,
  type Template,
  type MaterialTexture,
  goodsPrice,
  type CatalogExtension,
  type CustomGoods,
  type ProjectFile,
  type PriceList,
  type CustomHardware,
  type CustomMaterial,
  type MaterialUsage,
  trialBoard,
  trialFitting,
} from '@dafna/engine';
import { isMarkup } from '../src/b2b/limits';
import { checkVersion, versionOf, type Versioned } from './conflict';
import { LastGood } from './lastGood';
import { SheetTab, type PriceSheetConfig } from './priceSheet';

/**
 * D-20: the catalog extension (materials and hardware added on the manager page), stored in the
 * Google Sheet tab "Katalog". APPEND-ONLY: an entry is never deleted (only hidden from
 * customers) and its construction fields never change once saved, so every stored application
 * still regenerates exactly (ADR-011). mergeCatalog() enforces this on every save.
 *
 * Every server entry applies the extension (CachedCatalog.get) before it generates anything.
 */
export interface CatalogStore {
  load(): Promise<CatalogExtension>;
  /** ADR-030: the same, with the version a save can name */
  loadVersioned(): Promise<Versioned<CatalogExtension>>;
  /** ADR-030: with `expectVersion`, throws TabConflict if someone saved since that version */
  save(ext: CatalogExtension, expectVersion?: string): Promise<void>;
}

export class MemoryCatalogStore implements CatalogStore {
  saved: CatalogExtension = EMPTY_EXTENSION;
  async load() {
    return this.saved;
  }
  async loadVersioned() {
    return { value: this.saved, version: versionOf(this.saved) };
  }
  async save(ext: CatalogExtension, expectVersion?: string) {
    checkVersion('Katalog', versionOf(this.saved), expectVersion);
    this.saved = ext;
  }
}

/** Loads the extension at most once per `ttlMs` per warm instance and applies it to the engine. */
export class CachedCatalog {
  private readonly cache: LastGood<CatalogExtension>;
  constructor(store: CatalogStore, ttlMs = 60_000, now: () => number = Date.now) {
    this.cache = new LastGood(() => store.load(), ttlMs, now);
  }

  async get(): Promise<CatalogExtension> {
    const ext = await this.cache.get();
    applyCatalogExtension(ext);
    return ext;
  }

  set(ext: CatalogExtension) {
    this.cache.set(ext);
    applyCatalogExtension(ext);
  }
}

const USAGES: MaterialUsage[] = ['corpus', 'door', 'top'];
const THICKNESS = [16, 16.7, 18, 22, 25];
const HEX = /^#[0-9a-f]{6}$/i;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * D-31: a new entry taken from Dafna's 1C carries its 1C article and price (never stored in the
 * "Katalog" tab): the manager handler puts them into the price list under the new id.
 */
export interface ErpLink {
  id: string;
  kind: 'material' | 'hardware' | 'goods';
  /** ADR-058: absent = not in 1C, the price was typed on the page */
  article?: string;
  /** ADR-045: the exact 1C item (1C repeats articles) */
  key?: string;
  /** so'm: per sheet (material) or per unit (hardware) */
  price?: number;
  /** ADR-058: a finished good's own % */
  markupPct?: number;
  sheet?: { lengthMm: number; widthMm: number };
  /** ADR-060 update: nobody gave a price of it: `price` is a trial one */
  trial?: boolean;
}

export type MergeResult =
  { ok: true; ext: CatalogExtension; links: ErpLink[] } | { ok: false; field: string };

/** D-31: the 1C fields of an incoming new entry, validated */
function erpLinkOf(x: unknown): Omit<ErpLink, 'id' | 'kind'> | null {
  const v = x as {
    erpArticle?: unknown;
    erpKey?: unknown;
    erpPrice?: unknown;
    erpSheet?: unknown;
  } | null;
  const article = typeof v?.erpArticle === 'string' ? v.erpArticle.trim().slice(0, 40) : '';
  if (!article) return null;
  const key =
    typeof v?.erpKey === 'string' && /^[0-9a-f-]{36}$/i.test(v.erpKey) ? v.erpKey : undefined;
  const price =
    typeof v?.erpPrice === 'number' && Number.isFinite(v.erpPrice) && v.erpPrice >= 0
      ? Math.round(v.erpPrice)
      : undefined;
  const s = v?.erpSheet as { lengthMm?: unknown; widthMm?: unknown } | undefined;
  const mm = (n: unknown) => typeof n === 'number' && n >= 300 && n <= 6000;
  const sheet =
    s && mm(s.lengthMm) && mm(s.widthMm)
      ? { lengthMm: Math.round(s.lengthMm as number), widthMm: Math.round(s.widthMm as number) }
      : undefined;
  return { article, key, price, sheet };
}

/**
 * ADR-058: what a new entry brings for the price list: its 1C item, or - for one bought outside
 * 1C - the price typed next to it. null = nothing
 */
function priceOf(x: unknown): Omit<ErpLink, 'id' | 'kind'> | null {
  const link = erpLinkOf(x);
  if (link) return link;
  const v = x as { erpPrice?: unknown; erpSheet?: unknown } | null;
  // the same checks: read as if it had an article, then the article is left out
  const typed = erpLinkOf({ erpArticle: '-', erpPrice: v?.erpPrice, erpSheet: v?.erpSheet });
  return typed?.price ? { price: typed.price, sheet: typed.sheet } : null;
}

/** ADR-058: the page's own name for an entry that has no id yet */
const newKeyOf = (x: unknown) => {
  const k = (x as { newKey?: unknown } | null)?.newKey;
  return typeof k === 'string' && /^[a-z0-9]{1,20}$/.test(k) ? `new:${k}` : null;
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20) || 'brand';

/**
 * The manager's catalog -> the catalog to store. Saved entries keep their construction fields
 * (material: kind, thickness, usage; hardware: kind, brand key); only the name, decor code,
 * colour, swatch group, brand / model text, soft close and visibility may change. An entry
 * missing from the incoming list is kept unchanged (never deleted). New entries get new ids.
 */
/** D-21: where a decor photo may live (the Vercel Blob store; data URLs on the dev server) */
export function textureUrlAllowed(url: string, allowDataUrls = false): boolean {
  if (allowDataUrls && /^data:image\/(jpeg|png|webp);base64,/.test(url)) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com');
  } catch {
    return false;
  }
}

export function mergeCatalog(
  saved: CatalogExtension,
  incoming: unknown,
  options: { allowDataUrls?: boolean } = {},
): MergeResult {
  const inc = (incoming ?? {}) as {
    materials?: unknown;
    hardware?: unknown;
    textures?: unknown;
    collections?: unknown;
    goods?: unknown;
    projects?: unknown;
    offList?: unknown;
    hardwarePhotos?: unknown;
  };
  if (!Array.isArray(inc.materials ?? []) || !Array.isArray(inc.hardware ?? []))
    return { ok: false, field: 'catalog' };
  const rawM = (inc.materials ?? []) as Partial<CustomMaterial>[];
  const rawH = (inc.hardware ?? []) as Partial<CustomHardware>[];
  if (rawM.length > 500 || rawH.length > 200) return { ok: false, field: 'catalog' };

  const materials = saved.materials.map((m) => ({ ...m }));
  const links: ErpLink[] = [];
  /** ADR-045: a board taken from 1C on "Kolleksiyalar": its 1C key -> the id it gets here */
  const newIds = new Map<string, string>();
  const newTextures: Record<string, MaterialTexture> = {};
  let next = materials.length + 1;
  for (const [i, x] of rawM.entries()) {
    const name = text(x?.name, 80);
    const colorHex = text(x?.colorHex, 7);
    const group = x?.group === 'wood' ? 'wood' : 'plain';
    const code = text(x?.code, 40) || undefined;
    const visible = x?.visible !== false;
    if (!name || !HEX.test(colorHex)) return { ok: false, field: `materials.${i}` };
    const old = typeof x?.id === 'string' ? materials.find((m) => m.id === x.id) : undefined;
    const brand = text(x?.brand, 40) || undefined;
    const note = text(x?.note, 200) || undefined;
    if (old) {
      Object.assign(old, {
        name,
        code,
        colorHex: colorHex.toLowerCase(),
        group,
        visible,
        brand,
        note,
      });
      continue;
    }
    const kind = x?.kind === 'mdf' ? 'mdf' : x?.kind === 'ldsp' ? 'ldsp' : null;
    const usage = Array.isArray(x?.usage)
      ? USAGES.filter((u) => (x.usage as unknown[]).includes(u))
      : [];
    if (!kind || !THICKNESS.includes(Number(x?.thicknessMm)) || usage.length === 0)
      return { ok: false, field: `materials.${i}` };
    while (materials.some((m) => m.id === `x_m${next}`)) next++;
    const sheet = erpLinkOf({
      erpArticle: '-',
      erpSheet: (x as { erpSheet?: unknown }).erpSheet,
    })?.sheet;
    const link =
      priceOf(x) ??
      (sheet && {
        price: trialBoard({ kind, thicknessMm: Number(x?.thicknessMm) }, sheet),
        sheet,
        trial: true,
      });
    if (link) links.push({ ...link, id: `x_m${next}`, kind: 'material' });
    if (link?.key) newIds.set(`erp:${link.key}`, `x_m${next}`);
    const newM = newKeyOf(x);
    if (newM) newIds.set(newM, `x_m${next}`);
    // D-34: a picture taken from eman.uz becomes its decor photo (the manager sets the scale)
    const pic = (x as { erpPicture?: unknown } | null)?.erpPicture;
    if (typeof pic === 'string' && textureUrlAllowed(pic, options.allowDataUrls))
      newTextures[`x_m${next}`] = { url: pic, widthMm: 1000, heightMm: 1000 };
    materials.push({
      id: `x_m${next++}`,
      kind,
      name,
      code,
      thicknessMm: Number(x!.thicknessMm),
      colorHex: colorHex.toLowerCase(),
      group,
      usage,
      visible,
      brand,
      grain: x?.grain === true,
      moistureResistant: x?.moistureResistant === true,
      note,
    });
  }

  const hardware = saved.hardware.map((h) => ({ ...h }));
  let nextH = hardware.length + 1;
  for (const [i, x] of rawH.entries()) {
    const brand = text(x?.brand, 40);
    const model = text(x?.model, 60);
    const softClose = x?.softClose === true;
    const visible = x?.visible !== false;
    if (!brand || !model) return { ok: false, field: `hardware.${i}` };
    const old = typeof x?.id === 'string' ? hardware.find((h) => h.id === x.id) : undefined;
    const note = text(x?.note, 200) || undefined;
    // D-33: the customer's text and the photo are visual only: they may change at any time
    const info = text(x?.info, 400) || undefined;
    const photo = typeof x?.photoUrl === 'string' ? x.photoUrl : '';
    if (photo && !textureUrlAllowed(photo, options.allowDataUrls))
      return { ok: false, field: `hardware.${i}` };
    const photoUrl = photo || undefined;
    if (old) {
      Object.assign(old, { brand, model, softClose, visible, note, info, photoUrl });
      continue;
    }
    const kind = isFittingKind(x?.kind) ? x.kind : null;
    if (!kind) return { ok: false, field: `hardware.${i}` };
    // a brand option value unique within its kind, never one of the built-in brands
    let brandKey = `x_${slug(`${brand}_${model}`)}`;
    for (let n = 2; hardware.some((h) => h.kind === kind && h.brandKey === brandKey); n++)
      brandKey = `x_${slug(`${brand}_${model}`)}_${n}`;
    while (hardware.some((h) => h.id === `x_h${nextH}`)) nextH++;
    const newH = newKeyOf(x);
    if (newH) newIds.set(newH, `x_h${nextH}`);
    const linkH = priceOf(x) ?? { price: trialFitting(kind), trial: true };
    links.push({
      id: `x_h${nextH}`,
      kind: 'hardware',
      article: linkH.article,
      key: linkH.key,
      price: linkH.price,
      ...('trial' in linkH ? { trial: true } : {}),
    });
    hardware.push({
      id: `x_h${nextH++}`,
      kind,
      brandKey,
      brand,
      model,
      softClose,
      visible,
      note,
      info,
      photoUrl,
    });
  }
  // D-21: decor photos are visual only: the incoming set replaces the stored one
  let textures: Record<string, MaterialTexture> = { ...(saved.textures ?? {}) };
  if (inc.textures !== undefined) {
    if (typeof inc.textures !== 'object' || inc.textures === null)
      return { ok: false, field: 'textures' };
    textures = {};
    for (const [id, raw] of Object.entries(inc.textures)) {
      const t = raw as Partial<MaterialTexture> | null;
      const known =
        getMaterial(allMaterials, id) !== undefined || materials.some((m) => m.id === id);
      const size = (n: unknown) => typeof n === 'number' && n >= 50 && n <= 10000;
      if (
        !known ||
        !t ||
        typeof t.url !== 'string' ||
        !textureUrlAllowed(t.url, options.allowDataUrls) ||
        !size(t.widthMm) ||
        !size(t.heightMm)
      )
        return { ok: false, field: `textures.${id}` };
      textures[id] = {
        url: t.url,
        widthMm: Math.round(t.widthMm!),
        heightMm: Math.round(t.heightMm!),
      };
    }
  }
  // founder 2026-12-01: a collection's assortment is visual only: the incoming one replaces it
  let collections = saved.collections ?? {};
  if (inc.collections !== undefined) {
    const c = collectionsOf(withNewIds(inc.collections, newIds), materials, hardware);
    if (!c.ok) return { ok: false, field: c.field };
    collections = c.collections;
  }
  const goods = mergeGoods(saved.goods ?? [], inc.goods, options, links);
  if (!goods.ok) return { ok: false, field: goods.field };
  const projects = mergeProjects(saved.projects ?? [], inc.projects, materials, hardware, options);
  if (!projects.ok) return { ok: false, field: projects.field };
  // founder 2026-12-30: taken off the lists; never one a collection still offers or uses
  let offList = saved.offList ?? [];
  if (inc.offList !== undefined) {
    const known = (id: unknown): id is string =>
      typeof id === 'string' &&
      (materials.some((m) => m.id === id) ||
        hardware.some((h) => h.id === id) ||
        allMaterials.materials.some((m) => m.id === id));
    if (!Array.isArray(inc.offList) || inc.offList.length > 1000)
      return { ok: false, field: 'offList' };
    offList = [...new Set(inc.offList.filter(known))];
  }
  const inUse = new Set(
    Object.values(collections).flatMap((c) => [
      ...(c.decors ?? []),
      ...Object.values(c.hardware ?? {}),
      ...(c.fittings ?? []),
    ]),
  );
  // two people at once: one takes it off, the other puts it into a collection. In use wins
  offList = offList.filter((id) => !inUse.has(id));
  // a built-in fitting's photo is visual only, like a decor's
  let hardwarePhotos = saved.hardwarePhotos ?? {};
  if (inc.hardwarePhotos !== undefined) {
    if (typeof inc.hardwarePhotos !== 'object' || inc.hardwarePhotos === null)
      return { ok: false, field: 'hardwarePhotos' };
    hardwarePhotos = {};
    for (const [id, url] of Object.entries(inc.hardwarePhotos)) {
      if (
        !b2bHardware.items.some((h) => h.id === id) ||
        typeof url !== 'string' ||
        !textureUrlAllowed(url, options.allowDataUrls)
      )
        return { ok: false, field: `hardwarePhotos.${id}` };
      hardwarePhotos[id] = url;
    }
  }
  return {
    ok: true,
    ext: {
      materials,
      hardware,
      textures: { ...textures, ...newTextures },
      ...(Object.keys(collections).length > 0 ? { collections } : {}),
      ...(goods.goods.length > 0 ? { goods: goods.goods } : {}),
      ...(projects.projects.length > 0 ? { projects: projects.projects } : {}),
      ...(offList.length > 0 ? { offList } : {}),
      ...(Object.keys(hardwarePhotos).length > 0 ? { hardwarePhotos } : {}),
    },
    links,
  };
}

/**
 * ADR-058: the finished goods. Everything about one may change at any time (an application keeps
 * its name and sum as text); one missing from the request is kept, a new one gets its id.
 */
function mergeGoods(
  saved: CustomGoods[],
  raw: unknown,
  options: { allowDataUrls?: boolean },
  links: ErpLink[],
): { ok: true; goods: CustomGoods[] } | { ok: false; field: string } {
  const goods = saved.map((g) => ({ ...g }));
  if (raw === undefined) return { ok: true, goods };
  if (!Array.isArray(raw) || raw.length > 300) return { ok: false, field: 'goods' };
  const families = new Set(FAMILY_MODELS.map((m) => m.bazis!.family));
  for (const [i, x] of (raw as Partial<CustomGoods>[]).entries()) {
    const field = `goods.${i}`;
    // one line: the application's cell holds one good per line
    const name = text(x?.name, 80).replace(/\s+/g, ' ');
    const photoUrl = typeof x?.photoUrl === 'string' && x.photoUrl ? x.photoUrl : undefined;
    const collections = Array.isArray(x?.collections)
      ? [...new Set(x.collections)].filter((f) => families.has(f))
      : [];
    if (!name) return { ok: false, field };
    if (photoUrl && !textureUrlAllowed(photoUrl, options.allowDataUrls))
      return { ok: false, field };
    const entry = {
      name,
      info: text(x?.info, 400) || undefined,
      photoUrl,
      collections,
      visible: x?.visible !== false,
    };
    const old = typeof x?.id === 'string' ? goods.find((g) => g.id === x.id) : undefined;
    if (old) {
      Object.assign(old, entry);
      continue;
    }
    let n = goods.length + 1;
    while (goods.some((g) => g.id === `x_g${n}`)) n++;
    const id = `x_g${n}`;
    const price = priceOf(x)?.price;
    const typed = (x as { markupPct?: unknown } | null)?.markupPct;
    const markupPct = isMarkup(typed) ? typed : undefined;
    if (price || markupPct !== undefined)
      links.push({
        id,
        kind: 'goods',
        ...(price ? { price } : {}),
        ...(markupPct !== undefined ? { markupPct } : {}),
      });
    goods.push({ id, ...entry });
  }
  return { ok: true, goods };
}

/**
 * ADR-057: the collections being prepared. Everything may change; one missing from the request is
 * kept. Its boards and fittings are ones the catalogue has.
 */
function mergeProjects(
  saved: CollectionProject[],
  raw: unknown,
  materials: CustomMaterial[],
  hardware: CustomHardware[],
  options: { allowDataUrls?: boolean },
): { ok: true; projects: CollectionProject[] } | { ok: false; field: string } {
  const projects = saved.map((p) => ({ ...p }));
  if (raw === undefined) return { ok: true, projects };
  if (!Array.isArray(raw) || raw.length > 100) return { ok: false, field: 'projects' };
  const listOf = (v: unknown, max: number, ok: (x: string) => boolean): string[] | null =>
    Array.isArray(v) && v.length <= max && v.every((x) => typeof x === 'string' && ok(x))
      ? [...new Set(v as string[])]
      : null;
  for (const [i, x] of (raw as Partial<CollectionProject>[]).entries()) {
    const field = `projects.${i}`;
    const name = text(x?.name, 60).replace(/\s+/g, ' ');
    const photos = listOf(x?.photos ?? [], 20, (u) => textureUrlAllowed(u, options.allowDataUrls));
    const decors = listOf(
      x?.decors ?? [],
      40,
      (id) => materials.some((m) => m.id === id) || getMaterial(allMaterials, id) !== undefined,
    );
    const fittings = listOf(
      x?.hardware ?? [],
      80,
      (id) => hardware.some((h) => h.id === id) || hardwareV1.items.some((h) => h.id === id),
    );
    const files: unknown = x?.files ?? [];
    if (!name || !photos || !decors || !fittings) return { ok: false, field };
    if (!Array.isArray(files) || files.length > 60) return { ok: false, field };
    if (!files.every((f) => typeof f?.url === 'string' && textureUrlAllowed(f.url)))
      return { ok: false, field };
    const entry = {
      name,
      note: text(x?.note, 400) || undefined,
      photos,
      files: (files as Partial<ProjectFile>[]).map((f) => ({
        name: text(f.name, 120) || 'fayl',
        url: f.url!,
        sizeKb: Math.max(0, Math.round(Number(f.sizeKb) || 0)),
      })),
      decors,
      hardware: fittings,
      closed: x?.closed === true,
    };
    const old = typeof x?.id === 'string' ? projects.find((p) => p.id === x.id) : undefined;
    if (old) Object.assign(old, entry);
    else {
      let n = projects.length + 1;
      while (projects.some((p) => p.id === `x_c${n}`)) n++;
      projects.push({ id: `x_c${n}`, ...entry });
    }
  }
  return { ok: true, projects };
}

/**
 * ADR-045: the decors a collection names by a 1C key (`erp:<key>`) under the ids just given;
 * ADR-058: and what was typed by hand (`new:<key>`), its hinges and slides too
 */
function withNewIds(raw: unknown, ids: Map<string, string>): unknown {
  if (ids.size === 0 || typeof raw !== 'object' || raw === null) return raw;
  return Object.fromEntries(
    Object.entries(raw).map(([family, c]) => {
      if (typeof c !== 'object' || c === null) return [family, c];
      const { decors, hardware, fittings } = c as Partial<
        Record<keyof CollectionSettings, unknown>
      >;
      const now = (v: unknown) => ids.get(String(v)) ?? v;
      return [
        family,
        {
          ...c,
          ...(Array.isArray(decors) ? { decors: decors.map(now) } : {}),
          ...(Array.isArray(fittings) ? { fittings: fittings.map(now) } : {}),
          ...(typeof hardware === 'object' && hardware !== null
            ? {
                hardware: Object.fromEntries(
                  Object.entries(hardware).map(([from, to]) => [from, now(to)]),
                ),
              }
            : {}),
        },
      ];
    }),
  );
}

/**
 * Founder 2026-12-01: checks the manager's collection lists - a known collection; its decors are
 * boards that fit (16 mm LDSP, built-in or added); its sizes belong to its models' size / count
 * parameters and lie within their ranges; a hardware item its models use is replaced by one of
 * the same kind
 */
export function collectionsOf(
  raw: unknown,
  materials: CustomMaterial[],
  /** the added fittings, the ones of this very save too */
  added: CustomHardware[] = [],
): { ok: true; collections: Record<string, CollectionSettings> } | { ok: false; field: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return { ok: false, field: 'collections' };
  const out: Record<string, CollectionSettings> = {};
  // ADR-042: TINARIO's desks differ in thickness; a board has to fit one of the collection's
  const board = (id: unknown, models: Template[]) => {
    if (typeof id !== 'string') return false;
    const added = materials.find((m) => m.id === id);
    const material = added ? toMaterial(added) : getMaterial(allMaterials, id);
    return models.some((m) => isDecorBoard(material, decorThickness(m)));
  };
  const item = (id: string): ReplaceItem | undefined =>
    added.find((h) => h.id === id) ?? hardwareV1.items.find((i) => i.id === id);
  for (const [family, value] of Object.entries(raw)) {
    const models = FAMILY_MODELS.filter((m) => m.bazis!.family === family);
    const x = value as Partial<Record<keyof CollectionSettings, unknown>> | null;
    const field = `collections.${family}`;
    if (models.length === 0 || typeof x !== 'object' || x === null) return { ok: false, field };
    const c: CollectionSettings = {};
    if (x.decors !== undefined) {
      if (!Array.isArray(x.decors) || x.decors.length === 0 || x.decors.length > 40)
        return { ok: false, field: `${field}.decors` };
      if (!x.decors.every((id) => board(id, models)))
        return { ok: false, field: `${field}.decors` };
      c.decors = [...new Set(x.decors as string[])];
    }
    if (x.sizes !== undefined) {
      if (typeof x.sizes !== 'object' || x.sizes === null)
        return { ok: false, field: `${field}.sizes` };
      c.sizes = {};
      for (const [modelId, keys] of Object.entries(x.sizes)) {
        const model = models.find((m) => m.templateId === modelId);
        if (!model || typeof keys !== 'object' || keys === null)
          return { ok: false, field: `${field}.sizes.${modelId}` };
        const own: Record<string, number[]> = {};
        for (const [key, values] of Object.entries(keys as Record<string, unknown>)) {
          const def = model.parameters.find((p) => p.key === key && p.type === 'int');
          const f = `${field}.sizes.${modelId}.${key}`;
          if (!def?.customerValues || !Array.isArray(values)) return { ok: false, field: f };
          const kept = sizesWithin(def, values as number[]);
          if (
            kept.length === 0 ||
            kept.length !== new Set(values).size ||
            kept.length > MAX_SIZE_VALUES
          )
            return { ok: false, field: f };
          own[key] = kept;
        }
        c.sizes[modelId] = own;
      }
    }
    if (x.hardware !== undefined) {
      if (typeof x.hardware !== 'object' || x.hardware === null)
        return { ok: false, field: `${field}.hardware` };
      const used = new Set(models.flatMap(modelHardwareRefs));
      c.hardware = {};
      for (const [from, to] of Object.entries(x.hardware as Record<string, unknown>)) {
        const a = item(from);
        const b = typeof to === 'string' ? item(to) : undefined;
        if (!used.has(from) || !a || !b || !canReplace(a, b))
          return { ok: false, field: `${field}.hardware.${from}` };
        if (from !== to) c.hardware[from] = to as string;
      }
    }
    if (x.fittings !== undefined) {
      // ADR-058 update 4: of any type: one no model has a place for waits for its model
      const known = (id: unknown) => typeof id === 'string' && added.some((h) => h.id === id);
      if (!Array.isArray(x.fittings) || x.fittings.length > 100 || !x.fittings.every(known))
        return { ok: false, field: `${field}.fittings` };
      if (x.fittings.length > 0) c.fittings = [...new Set(x.fittings as string[])];
    }
    out[family] = c;
  }
  return { ok: true, collections: out };
}

/* ---------- the "Katalog" tab ---------- */

export const CATALOG_TAB = 'Katalog';
export const CATALOG_HEADER = [
  'Turi',
  'Kod',
  'Nomi / brend',
  'Dekor kodi / model',
  'Material turi / furnitura turi',
  'Qalinligi (mm)',
  'Rang',
  'Guruh / yumshoq yopiladi',
  'Ishlatilishi / brend kaliti',
  "Mijozga ko'rinadi",
  'Ishlab chiqaruvchi',
  "Tekstura yo'nalishi",
  'Namlikka chidamli',
  'Izoh',
  // D-33: furnitura only
  "Mijoz uchun ma'lumot",
  'Rasm',
];

export function catalogToRows(ext: CatalogExtension): (string | number)[][] {
  return [
    CATALOG_HEADER,
    ...ext.materials.map((m) => [
      'material',
      m.id,
      m.name,
      m.code ?? '',
      m.kind,
      m.thicknessMm,
      m.colorHex,
      m.group,
      m.usage.join(','),
      m.visible ? 'ha' : "yo'q",
      m.brand ?? '',
      m.grain ? 'ha' : "yo'q",
      m.moistureResistant ? 'ha' : "yo'q",
      m.note ?? '',
    ]),
    ...ext.hardware.map((h) => [
      'furnitura',
      h.id,
      h.brand,
      h.model,
      h.kind,
      '',
      '',
      h.softClose ? 'ha' : "yo'q",
      h.brandKey,
      h.visible ? 'ha' : "yo'q",
      '',
      '',
      '',
      h.note ?? '',
      h.info ?? '',
      h.photoUrl ?? '',
    ]),
    ...Object.entries(ext.textures ?? {}).map(([id, t]) => [
      'tekstura',
      id,
      t.url,
      '',
      '',
      t.widthMm,
      t.heightMm,
    ]),
    // founder 2026-12-01: a collection's lists, one row each ("ranglar", "olcham:<model>:<key>",
    // "furnitura:<item>", "furniturasi": the attached ones)
    ...Object.entries(ext.collections ?? {}).flatMap(([family, c]) => [
      ...(c.decors ? [['kolleksiya', family, 'ranglar', c.decors.join(',')]] : []),
      ...(c.fittings ? [['kolleksiya', family, 'furniturasi', c.fittings.join(',')]] : []),
      ...Object.entries(c.sizes ?? {}).flatMap(([model, keys]) =>
        Object.entries(keys).map(([key, v]) => [
          'kolleksiya',
          family,
          `olcham:${model}:${key}`,
          v.join(','),
        ]),
      ),
      ...Object.entries(c.hardware ?? {}).map(([from, to]) => [
        'kolleksiya',
        family,
        `furnitura:${from}`,
        to,
      ]),
    ]),
    // founder 2026-12-30: off the lists; a built-in fitting's photo
    ...(ext.offList ?? []).map((id) => ['chiqarilgan', id]),
    ...Object.entries(ext.hardwarePhotos ?? {}).map(([id, url]) => ['furnitura_rasm', id, url]),
    // ADR-058: the finished goods; their collections in the code column
    ...(ext.goods ?? []).map((g) => [
      'tovar',
      g.id,
      g.name,
      g.collections.join(','),
      '',
      '',
      '',
      '',
      '',
      g.visible ? 'ha' : "yo'q",
      '',
      '',
      '',
      '',
      g.info ?? '',
      g.photoUrl ?? '',
    ]),
    // ADR-057: collections being prepared: boards, fittings, then files and photos
    ...(ext.projects ?? []).map((p) => [
      'loyiha',
      p.id,
      p.name,
      p.decors.join(','),
      '',
      '',
      '',
      '',
      p.hardware.join(','),
      p.closed ? "yo'q" : 'ha',
      '',
      '',
      '',
      p.note ?? '',
      JSON.stringify(p.files),
      JSON.stringify(p.photos),
    ]),
  ];
}

/** ADR-057: a list kept as JSON in one cell; a cell changed by hand never stops the catalogue */
function cellList(cell: string): unknown[] {
  try {
    const v: unknown = JSON.parse(cell || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function rowsToCatalog(rows: unknown[][]): CatalogExtension {
  const materials: CustomMaterial[] = [];
  const hardware: CustomHardware[] = [];
  const textures: Record<string, MaterialTexture> = {};
  const collections: Record<string, CollectionSettings> = {};
  const goods: CustomGoods[] = [];
  const projects: CollectionProject[] = [];
  const offList: string[] = [];
  const hardwarePhotos: Record<string, string> = {};
  const s = (v: unknown) => String(v ?? '').trim();
  for (const r of rows.slice(1)) {
    const c = (i: number) => s(r[i]);
    const [type, id, name, code, kind, thick, color, group, usage, visible] = [
      c(0),
      c(1),
      c(2),
      c(3),
      c(4),
      c(5),
      c(6),
      c(7),
      c(8),
      c(9),
    ];
    if (type === 'material' && id && (kind === 'ldsp' || kind === 'mdf')) {
      materials.push({
        id,
        kind,
        name: name || id,
        code: code || undefined,
        thicknessMm: Number(thick.replace(',', '.')) || 16,
        colorHex: HEX.test(color) ? color : '#cccccc',
        group: group === 'wood' ? 'wood' : 'plain',
        usage: USAGES.filter((u) => usage.split(',').includes(u)),
        visible: visible !== "yo'q",
        brand: c(10) || undefined,
        grain: c(11) === 'ha',
        moistureResistant: c(12) === 'ha',
        note: c(13) || undefined,
      });
    } else if (type === 'kolleksiya' && id && name && code) {
      const c = (collections[id] ??= {});
      const list = code
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      if (name === 'ranglar') c.decors = list;
      else if (name === 'furniturasi') c.fittings = list;
      else if (name.startsWith('olcham:')) {
        const [, model, key] = name.split(':');
        if (model && key) ((c.sizes ??= {})[model] ??= {})[key] = list.map(Number);
      } else if (name.startsWith('furnitura:')) (c.hardware ??= {})[name.slice(10)] = code;
    } else if (type === 'tovar' && id && name) {
      goods.push({
        id,
        name,
        info: c(14) || undefined,
        photoUrl: c(15) || undefined,
        collections: code
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        visible: visible !== "yo'q",
      });
    } else if (type === 'loyiha' && id && name) {
      const ids = (cell: string) =>
        cell
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
      projects.push({
        id,
        name,
        note: c(13) || undefined,
        photos: cellList(c(15)).filter((u): u is string => typeof u === 'string'),
        files: cellList(c(14)).filter(
          (f): f is ProjectFile => typeof (f as ProjectFile | null)?.url === 'string',
        ),
        decors: ids(code),
        hardware: ids(usage),
        closed: visible === "yo'q",
      });
    } else if (type === 'chiqarilgan' && id) {
      offList.push(id);
    } else if (type === 'furnitura_rasm' && id && textureUrlAllowed(name)) {
      hardwarePhotos[id] = name;
    } else if (type === 'tekstura' && id && textureUrlAllowed(name)) {
      textures[id] = {
        url: name,
        widthMm: Number(thick) || 1000,
        heightMm: Number(color) || 1000,
      };
    } else if (type === 'furnitura' && id && isFittingKind(kind) && usage) {
      hardware.push({
        id,
        kind,
        brandKey: usage,
        brand: name || id,
        model: code,
        softClose: group === 'ha',
        visible: visible !== "yo'q",
        note: c(13) || undefined,
        // D-33: what the customer reads, and the photo
        info: c(14) || undefined,
        photoUrl: c(15) || undefined,
      });
    }
  }
  return {
    materials,
    hardware,
    textures,
    ...(Object.keys(collections).length > 0 ? { collections } : {}),
    ...(goods.length > 0 ? { goods } : {}),
    ...(projects.length > 0 ? { projects } : {}),
    ...(offList.length > 0 ? { offList } : {}),
    ...(Object.keys(hardwarePhotos).length > 0 ? { hardwarePhotos } : {}),
  };
}

export class GoogleSheetsCatalogStore implements CatalogStore {
  private readonly tab: SheetTab;
  constructor(config: PriceSheetConfig) {
    this.tab = new SheetTab(config, CATALOG_TAB, {
      widths: [90, 150, 220, 160, 130, 90, 80, 120, 160, 90, 130, 90, 90, 220, 260, 220],
    });
  }
  async load() {
    return rowsToCatalog(await this.tab.read());
  }
  async loadVersioned() {
    const { value, version } = await this.tab.readVersioned();
    return { value: rowsToCatalog(value), version };
  }
  async save(ext: CatalogExtension, expectVersion?: string) {
    await this.tab.write(catalogToRows(ext), expectVersion);
  }
}

const json = (status: number, body: unknown, maxAge = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    },
  });

/**
 * GET /api/catalog: the extension for the kiosk (no costs in it). ADR-058: with finished goods, also
 * what the customer pays for each (final numbers, ADR-016); without the price list they go
 * unpriced ("the manager will tell"), never missing.
 */
export async function handleCatalog(
  req: Request,
  catalog: CachedCatalog,
  prices?: { get(): Promise<{ list: PriceList }> },
): Promise<Response> {
  if (req.method !== 'GET') return json(405, { error: { code: 'method_not_allowed' } });
  // ADR-057: what is being prepared stays in the office
  const ext = { ...(await catalog.get()) };
  delete ext.projects;
  const goods = (ext.goods ?? []).filter((g) => g.visible);
  if (goods.length === 0 || !prices) return json(200, ext, 30);
  const list = await prices.get().then(
    (r) => r.list,
    () => null,
  );
  const goodsPrices = Object.fromEntries(goods.map((g) => [g.id, list && goodsPrice(list, g.id)]));
  return json(200, { ...ext, goodsPrices }, 30);
}
