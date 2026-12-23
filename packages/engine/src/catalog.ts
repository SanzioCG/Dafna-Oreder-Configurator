import materialsV0Json from '../catalog/materials.v0.json' with { type: 'json' };
import materialsV1Json from '../catalog/materials.v1.json' with { type: 'json' };
import materialsV11Json from '../catalog/materials.v1_1.json' with { type: 'json' };
import materialsV12Json from '../catalog/materials.v1_2.json' with { type: 'json' };
import materialsV13Json from '../catalog/materials.v1_3.json' with { type: 'json' };
import materialsV14Json from '../catalog/materials.v1_4.json' with { type: 'json' };
import materialsV15Json from '../catalog/materials.v1_5.json' with { type: 'json' };
import type { Material, MaterialCatalog, Template } from './types.js';

/** Material catalog 0.1.0: placeholder decors (templates up to 0.5.0). Archived, never edited. */
export const materialsV0: MaterialCatalog = materialsV0Json as MaterialCatalog;

/**
 * Material catalog 1.0.0 (D-6): Dafna's price list — EGGER decors and Dafna LDSP 16 / 18 mm
 * (corpus + doors), LMDF 16 / 16.7 mm (doors only). Colours sampled from the price-list
 * swatches, every entry unconfirmed until textures / exact colours arrive.
 */
export const materialsV1: MaterialCatalog = materialsV1Json as MaterialCatalog;

/**
 * Material catalog 1.1.0 (D-8) = every 1.0.0 entry unchanged + Dafna table-top boards (22 / 25 mm)
 * + metal frame finishes (desk legs, pedestal castors). Used by the pedestal and desk templates;
 * the wardrobe stays on 1.0.0 so its applications regenerate unchanged.
 */
export const materialsV1_1: MaterialCatalog = materialsV11Json as MaterialCatalog;

/**
 * Material catalog 1.2.0 (ADR-025) = every 1.1.0 entry unchanged + the boards of Dafna's Bazis
 * families (MODEST: Kashemir from Kronospan #5981 and from UFA #01901). Used by the Bazis models.
 */
export const materialsV1_2: MaterialCatalog = materialsV12Json as MaterialCatalog;

/**
 * Material catalog 1.3.0 (founder 2026-12-01) = every 1.2.0 entry unchanged + Дуб Сонома 16 mm,
 * one of the decors a collection model is offered in. Used by the parametric Bazis models
 * (bazis-param-v1).
 */
export const materialsV1_3: MaterialCatalog = materialsV13Json as MaterialCatalog;

/**
 * Material catalog 1.4.0 (CYBER, 2026-12-21) = every 1.3.0 entry unchanged + the CYBER boards
 * (white smooth UFA #0100 body, Ultradecor smoky green #C521 fronts). Used by the CYBER models.
 */
export const materialsV1_4: MaterialCatalog = materialsV14Json as MaterialCatalog;

/**
 * Material catalog 1.5.0 (ADR-042, 2026-12-23) = every 1.4.0 entry unchanged + the grey steel
 * frame and the 19 mm tops of the electric height-adjustable desk. Used by the TINARIO model.
 */
export const materialsV1_5: MaterialCatalog = materialsV15Json as MaterialCatalog;

/** The wardrobe's current catalog (wardrobe 0.6.0 / 0.7.0). */
export const currentCatalog: MaterialCatalog = materialsV1;

/** Every material known to any current product (the UI looks decors up here). */
export const allMaterials: MaterialCatalog = materialsV1_5;

const before = (a: string, b: string) => {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
};

/**
 * The catalog a template was released with (its material ids live there). Archived: never edit
 * an entry, add one for every new template. Wardrobe: <0.6.0 -> 0.1.0, >=0.6.0 -> 1.0.0;
 * pedestal / desk 0.1.0 -> 1.1.0; ADR-025 Bazis models -> 1.2.0.
 */
export function catalogForTemplate(template: Template): MaterialCatalog {
  // founder 2026-12-01: the parametric collection models offer more decors (catalog 1.3.0)
  // CYBER (2026-12-21): its own boards (catalog 1.4.0)
  if (template.bazis?.family === 'CYBER') return materialsV1_4;
  // ADR-042: the electric desk's frame finishes (catalog 1.5.0)
  if (template.bazis?.family === 'TINARIO') return materialsV1_5;
  if (template.bazis) return template.bazis.param ? materialsV1_3 : materialsV1_2;
  if (template.templateId === 'wardrobe') {
    if (before(template.templateVersion, '0.6.0')) return materialsV0;
    // D-26: from 0.13.0 the wardrobe stands on feet (metal_black, catalog 1.1.0 = 1.0.0 + more)
    return before(template.templateVersion, '0.13.0') ? materialsV1 : materialsV1_1;
  }
  return materialsV1_1;
}

/**
 * Catalog 0.1.0 placeholder -> nearest catalog 1.0.0 decor, for migrating drafts made before
 * template 0.6.0. A migrated draft reports every mapped decor (MIGRATION_MATERIAL_CHANGED),
 * except the white board whose id is unchanged.
 */
export const MATERIAL_MAP_V0_V1: Readonly<Record<string, string>> = {
  ldsp_white_16: 'ldsp_white_16',
  ldsp_light_grey_16: 'egger_u707_st9_16',
  ldsp_beige_16: 'egger_u702_st9_16',
  ldsp_oak_light_16: 'egger_h3860_st9_16',
  ldsp_anthracite_16: 'egger_u963_st9_16',
  ldsp_white_18: 'egger_w1000_st9_18',
};

/** D-20: materials added on the admin page (extension.ts registers the lookup). */
let materialFallback: ((id: string) => Material | undefined) | null = null;
export function setMaterialFallback(fn: ((id: string) => Material | undefined) | null): void {
  materialFallback = fn;
}

export function getMaterial(catalog: MaterialCatalog, id: unknown): Material | undefined {
  if (typeof id !== 'string') return undefined;
  return catalog.materials.find((m) => m.id === id) ?? materialFallback?.(id);
}
