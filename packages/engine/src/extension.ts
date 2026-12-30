import { hardwareV1 } from './bom.js';
import { allMaterials, getMaterial, setMaterialFallback } from './catalog.js';
import { setCollections, type CollectionSettings } from './collections.js';
import { FAMILY_MODELS } from './families.js';
import type { CustomGoods } from './goods.js';
import type { CollectionProject } from './project.js';
import { PRODUCT_TEMPLATES } from './template.js';
import type {
  Material,
  MaterialCatalog,
  MaterialKind,
  ParamDef,
  ParamValue,
  Params,
  Template,
} from './types.js';

/**
 * D-20: the catalog extension — materials and hardware the manager adds on the admin page, on
 * top of the versioned catalogs. Applied at runtime (kiosk: from GET /api/catalog; server: from
 * the sheet tab "Katalog") to the CURRENT templates: a new material becomes an option of the
 * material parameters it is meant for, a new hinge / slide a new brand option.
 *
 * Reproducibility (ADR-011) holds because the extension is append-only: an entry is never
 * deleted (only hidden from customers) and its construction fields (kind, thickness, usage,
 * hardware kind) never change once saved; the server enforces this. getMaterial() falls back to
 * the extension, so every stored application still regenerates.
 */
export type MaterialUsage = 'corpus' | 'door' | 'top';

export interface CustomMaterial {
  /** "x_…", assigned by the server */
  id: string;
  /** LDSP or MDF (LMDF fronts are MDF); HDF is the back panel only */
  kind: Extract<MaterialKind, 'ldsp' | 'mdf'>;
  /** shown as typed (material names are never translated) */
  name: string;
  /** supplier decor code, e.g. "EGGER H3157 ST12" */
  code?: string;
  thicknessMm: number;
  colorHex: string;
  group: 'plain' | 'wood';
  usage: MaterialUsage[];
  /** false = hidden from customers (kept for old applications) */
  visible: boolean;
  /** manufacturer, e.g. "Egger", "Kronospan" */
  brand?: string;
  /** the decor has a grain direction (parts are cut along it); locked once saved */
  grain?: boolean;
  /** moisture resistant board (kitchen / bathroom); locked once saved */
  moistureResistant?: boolean;
  /** free note for the office (supplier, delivery time, …) */
  note?: string;
}

/**
 * ADR-058: what a fitting is, chosen from this list when it is added: it says where the fitting
 * belongs in the configurator (which drawn item a collection may use it instead of)
 */
export const FITTING_KINDS = [
  'hinge',
  'slide',
  'handle',
  'foot',
  'castor',
  'rail',
  'hanger',
  'lock',
  'lift_frame',
  'other',
] as const;
export type FittingKind = (typeof FITTING_KINDS)[number];
export const isFittingKind = (x: unknown): x is FittingKind =>
  (FITTING_KINDS as readonly unknown[]).includes(x);

export interface CustomHardware {
  /** hardware item id, "x_…" */
  id: string;
  kind: FittingKind;
  /** brand option value of hingeBrand / slideBrand (any other kind: only a unique key) */
  brandKey: string;
  /** brand as written, e.g. "Blum" */
  brand: string;
  /** model, e.g. "Clip Top Blumotion" */
  model: string;
  softClose: boolean;
  visible: boolean;
  /** free note for the office */
  note?: string;
  /**
   * D-33: what the customer reads on the kiosk card (features, guarantee, …). Visual only: may
   * change at any time
   */
  info?: string;
  /** D-33: a photo of the mechanism for the kiosk card (uploaded on the manager page) */
  photoUrl?: string;
}

/**
 * D-21: a decor photo for the 3D view and the swatches, for any material (built-in or added).
 * Visual only: it never changes a part, so it may be replaced or removed at any time.
 * widthMm × heightMm = the real board area the photo shows (the 3D view tiles it at that scale).
 */
export interface MaterialTexture {
  url: string;
  widthMm: number;
  heightMm: number;
}

export interface CatalogExtension {
  materials: CustomMaterial[];
  hardware: CustomHardware[];
  /** D-21: material id -> its decor photo */
  textures?: Record<string, MaterialTexture>;
  /** founder 2026-12-01: collection name ("MODEST") -> its assortment (collections.ts) */
  collections?: Record<string, CollectionSettings>;
  /** ADR-058: finished things sold next to the furniture */
  goods?: CustomGoods[];
  /** ADR-057: collections being prepared (the office only: GET /api/catalog leaves them out) */
  projects?: CollectionProject[];
  /**
   * Founder 2026-12-30 ("ro'yxatdan chiqarish"): boards and fittings taken off the office's lists:
   * offered nowhere any more. The entries themselves stay, so stored applications open as before
   */
  offList?: string[];
  /** founder 2026-12-30: a photo of a built-in fitting (an added one carries its own) */
  hardwarePhotos?: Record<string, string>;
}

export const EMPTY_EXTENSION: CatalogExtension = { materials: [], hardware: [], textures: {} };

/** material parameter -> what a material must be meant for to appear there */
const PARAM_USAGE: Record<string, MaterialUsage> = {
  corpusMaterial: 'corpus',
  doorMaterial: 'door',
  topMaterial: 'top',
};
/**
 * D-36: a board added for carcasses also fits a desk top (Dafna's desk top is a 16 mm LDSP
 * doubled, D-22 / D-26), so the desk offers the manager's boards, not the demo decors.
 */
const fitsUsage = (m: CustomMaterial, usage: MaterialUsage) =>
  m.usage.includes(usage) || (usage === 'top' && m.usage.includes('corpus'));
type BrandKind = Extract<FittingKind, 'hinge' | 'slide'>;
const BRAND_PARAM: Record<BrandKind, string> = {
  hinge: 'hingeBrand',
  slide: 'slideBrand',
};

const cloneBrands = (b: Record<string, Record<string, string>>) =>
  Object.fromEntries(Object.entries(b).map(([k, v]) => [k, { ...v }]));

let current: CatalogExtension = EMPTY_EXTENSION;
const materialById = new Map<string, Material>();
/** the options each template parameter had before any extension (to re-apply idempotently) */
const baseOptions = new WeakMap<object, readonly ParamValue[]>();
/** founder 2026-12-01: the customer values each size parameter had before any extension */
const baseValues = new WeakMap<object, readonly number[]>();

/** a collection model's decor replaces its LDSP (16 mm unless told): only such a board can be one */
export const isDecorBoard = (m: Material | undefined, thicknessMm = 16): m is Material =>
  m !== undefined && m.kind === 'ldsp' && m.thicknessMm === thicknessMm;

/** the board thickness a collection model is drawn in (ADR-042: a milled TINARIO top is 19 mm) */
export const decorThickness = (template: Template | undefined): number =>
  getMaterial(allMaterials, template?.parameters.find((p) => p.key === 'decor')?.default)
    ?.thicknessMm ?? 16;

/** a size list kept to integers within the parameter's range, sorted, without repeats */
export function sizesWithin(def: ParamDef, values: readonly number[]): number[] {
  const ok = values.filter(
    (v) =>
      Number.isInteger(v) &&
      (def.min === undefined || v >= def.min) &&
      (def.max === undefined || v <= def.max),
  );
  return [...new Set(ok)].sort((a, b) => a - b);
}

/**
 * Founder 2026-12-01: the decors a collection model is offered in - the manager's list for its
 * collection, else the model's own (the template's) - boards that exist and fit only.
 */
export function collectionDecors(template: Template, catalog: MaterialCatalog): string[] {
  if (!template.bazis) return [];
  const fits = (list: string[]) =>
    list.filter((id) => isDecorBoard(getMaterial(catalog, id), decorThickness(template)));
  // ADR-042: TINARIO's desks differ in thickness; a list without this one's boards leaves its own
  const listed = fits(current.collections?.[template.bazis.family]?.decors ?? []);
  return listed.length > 0 ? listed : fits(ownDecors(template));
}

/**
 * Decors a template still lists but the site no longer offers by itself (founder 2026-12-25:
 * walnut H3710, "bu esa kerak emas" - no 16 mm board of it to buy). They stay valid parameter
 * values, so the applications sent in them open as before.
 */
const RETIRED_DECORS: ReadonlySet<string> = new Set(['egger_h3710_st12_16']);

/** a collection model's own decors (its template's list, whatever the manager's list) */
export function ownDecors(template: Template): string[] {
  const def = template.parameters.find((p) => p.key === 'decor');
  const listed = def ? (baseOptions.get(def) ?? def.options ?? []).map(String) : [];
  return listed.filter((id) => !RETIRED_DECORS.has(id));
}

/** a size parameter's own customer values (its template's, whatever the manager's list) */
export function ownValues(def: ParamDef): number[] {
  return [...(baseValues.get(def) ?? def.customerValues ?? [])];
}
/** the hardware catalog before any extension (captured on the first apply) */
let base: { items: typeof hardwareV1.items; brands: typeof hardwareV1.brands } | null = null;

export function toMaterial(m: CustomMaterial): Material {
  return {
    id: m.id,
    kind: m.kind,
    decorName: m.name,
    code: m.code,
    thicknessMm: m.thicknessMm,
    colorHex: m.colorHex,
    group: m.group,
    textureUrl: null,
    customerVisible: m.visible,
    unconfirmed: false,
    note: m.note ? `D-20 (admin): ${m.note}` : 'D-20: added on the admin page',
  };
}

/** Replaces the active extension (idempotent: applying the same extension twice is a no-op). */
export function applyCatalogExtension(ext: CatalogExtension): void {
  current = ext;
  materialById.clear();
  for (const m of ext.materials) materialById.set(m.id, toMaterial(m));
  setMaterialFallback((id) => materialById.get(id));
  base ??= { items: hardwareV1.items.slice(), brands: cloneBrands(hardwareV1.brands) };

  for (const template of Object.values(PRODUCT_TEMPLATES)) {
    for (const def of template.parameters) {
      if (def.type !== 'enum' || !def.options) continue;
      const usage = PARAM_USAGE[def.key];
      const kind = (Object.keys(BRAND_PARAM) as BrandKind[]).find(
        (k) => BRAND_PARAM[k] === def.key,
      );
      if (!usage && !kind) continue;
      if (!baseOptions.has(def)) baseOptions.set(def, def.options.slice());
      const own = baseOptions.get(def)!;
      const extra = usage
        ? ext.materials
            // the parameter's own kind rule stays (e.g. no MDF carcass on the pedestal)
            .filter((m) => fitsUsage(m, usage) && (def.materialKinds ?? []).includes(m.kind))
            .map((m) => m.id)
        : ext.hardware.filter((h) => h.kind === kind).map((h) => h.brandKey);
      (def as { options: ParamValue[] }).options = [
        ...own,
        ...extra.filter((x) => !own.includes(x)),
      ];
    }
  }

  // founder 2026-12-01: the collection models' decors and sizes (the manager's lists)
  setCollections(ext.collections);
  for (const model of FAMILY_MODELS) {
    const mine = ext.collections?.[model.bazis!.family];
    for (const def of model.parameters) {
      if (def.key === 'decor' && def.options) {
        if (!baseOptions.has(def)) baseOptions.set(def, def.options.slice());
        const own = baseOptions.get(def)!;
        const mm = decorThickness(model);
        // every added board of the model's thickness stays valid (an application keeps its decor
        // once taken out of the list); the list itself is what collectionDecors() offers
        const extra = [
          ...ext.materials.filter((m) => isDecorBoard(toMaterial(m), mm)).map((m) => m.id),
          ...(mine?.decors ?? []).filter((id) => isDecorBoard(getMaterial(allMaterials, id), mm)),
        ];
        (def as { options: ParamValue[] }).options = [
          ...own,
          ...[...new Set(extra)].filter((x) => !own.includes(x)),
        ];
      }
      if (def.type === 'int' && def.customerValues) {
        if (!baseValues.has(def)) baseValues.set(def, def.customerValues.slice());
        const values = mine?.sizes?.[model.templateId]?.[def.key];
        def.customerValues = values ? sizesWithin(def, values) : baseValues.get(def)!.slice();
      }
    }
  }

  hardwareV1.items.length = 0;
  hardwareV1.items.push(...base.items);
  hardwareV1.brands = cloneBrands(base.brands);
  for (const h of ext.hardware) {
    hardwareV1.items.push({
      id: h.id,
      kind: h.kind,
      brand: h.brand,
      nameKey: `${h.brand} ${h.model}`,
      model: h.model,
      softClose: h.softClose,
      unit: h.kind === 'slide' ? 'pair' : h.kind === 'rail' ? 'm' : 'pcs',
      unconfirmed: false,
    });
    // a handle or a foot is no brand to choose: the collection says which one it uses
    if (h.kind in BRAND_PARAM) (hardwareV1.brands[h.kind] ??= {})[h.brandKey] = h.id;
  }
}

export function catalogExtension(): CatalogExtension {
  return current;
}

/** D-21: the decor photo of a material: the manager's upload, else the catalogue's own (ADR-042) */
export function textureFor(id: string): MaterialTexture | undefined {
  const own = getMaterial(allMaterials, id);
  return (
    current.textures?.[id] ??
    (own?.textureUrl && own.textureSizeMm
      ? { url: own.textureUrl, ...own.textureSizeMm }
      : undefined)
  );
}

/** ADR-058: a fitting added on the manager page, by its item id (its photo and text) */
export const extensionHardware = (id: string): CustomHardware | undefined =>
  current.hardware.find((h) => h.id === id);

/** a fitting's photo for the customer: the one put on the manager page, else none */
export const hardwarePhoto = (id: string): string | undefined =>
  extensionHardware(id)?.photoUrl ?? current.hardwarePhotos?.[id];

/** taken off the office's lists (CatalogExtension.offList) */
export const isOffList = (id: string): boolean => current.offList?.includes(id) ?? false;

/** the extension's hardware behind a brand option value (labels in the hardware step) */
export function extensionBrand(kind: BrandKind, brandKey: string): CustomHardware | undefined {
  return current.hardware.find((h) => h.kind === kind && h.brandKey === brandKey);
}

/**
 * D-35 / D-37: the kiosk shows what the manager took from 1C. A material parameter (corpus,
 * door, top) offers ONLY the visible boards the manager added (none added = an empty list, the
 * kiosk says so); a brand parameter (hinges, slides) offers the added brands once there is one,
 * until then the built-in ones. Nothing is removed from the template: stored applications keep
 * their built-in materials and still regenerate.
 */
export function kioskOptions(def: ParamDef): readonly ParamValue[] {
  const opts = def.options ?? [];
  const usage = PARAM_USAGE[def.key];
  const kind = (Object.keys(BRAND_PARAM) as BrandKind[]).find((k) => BRAND_PARAM[k] === def.key);
  if (!usage && !kind) return opts;
  const added = new Set<ParamValue>(
    usage
      ? current.materials.filter((m) => m.visible).map((m) => m.id)
      : current.hardware.filter((h) => h.visible && h.kind === kind).map((h) => h.brandKey),
  );
  const own = opts.filter((o) => added.has(o));
  // D-37: boards come ONLY from what the manager took from 1C - no demo decor is ever offered
  // (an empty list = "not added yet"); hinge / slide brands keep the built-ins until one is added
  if (own.length === 0 && !usage) return opts;
  return opts.filter((o) => o === 'same_as_corpus' || added.has(o));
}

/** D-35: params with every material / brand the kiosk no longer offers moved to an offered one */
export function kioskParams(template: Template, params: Params): Params {
  let out = params;
  for (const def of template.parameters) {
    if (def.type !== 'enum') continue;
    const offered = kioskOptions(def);
    if (offered === def.options) continue;
    const v = out[def.key] ?? def.default;
    if (offered.includes(v as ParamValue)) continue;
    const first = offered.find((o) => o !== 'same_as_corpus');
    if (first !== undefined) out = { ...out, [def.key]: first };
  }
  return out;
}
