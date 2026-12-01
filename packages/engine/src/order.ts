import { catalogForTemplate, getMaterial } from './catalog.js';
import { resolveParams } from './params.js';
import { getStringConstant, wardrobeTemplate } from './template.js';
import {
  ORDER_SCHEMA_VERSION,
  type GenerateResult,
  type MaterialCatalog,
  type OrderDraft,
  type OrderDraftMaterials,
  type Panel,
  type Template,
} from './types.js';
import { SAME_AS_CORPUS } from './wardrobe.js';

/**
 * ADR-025: a Bazis model's materials from its boards: the corpus = the board with the most area
 * (fronts and the back aside), the doors = the fronts' board, the back = the back's board.
 */
function bazisMaterials(result: GenerateResult, catalog: MaterialCatalog): OrderDraftMaterials {
  const FRONTS = new Set(['door', 'drawer_front']);
  const largest = (panels: Panel[]) => {
    const area = new Map<string, number>();
    for (const p of panels)
      area.set(p.material, (area.get(p.material) ?? 0) + p.lengthMm * p.widthMm);
    const id = [...area].sort((a, b) => b[1] - a[1])[0]?.[0];
    return id === undefined ? null : (getMaterial(catalog, id) ?? null);
  };
  const boards = result.panels.filter((p) => p.role !== 'frame');
  return {
    corpus: largest(
      boards.filter(
        (p) => !FRONTS.has(p.role) && p.role !== 'back' && !p.role.startsWith('drawer_'),
      ),
    ),
    doors: largest(boards.filter((p) => FRONTS.has(p.role))),
    back: largest(boards.filter((p) => p.role === 'back')),
  };
}

export interface OrderDraftOptions {
  template?: Template;
  catalog?: MaterialCatalog;
  /** Injectable clock for deterministic output (tests). */
  now?: () => Date;
}

/**
 * Builds the order draft JSON (schema dafna-order/0.3-draft: door panels carry hingeMount). Contains no price fields
 * (price comes in a later batch). Materials are embedded as full catalog entries so the draft
 * stays readable even after the catalog changes.
 */
export function toOrderDraft(
  params: unknown,
  result: GenerateResult,
  options: OrderDraftOptions = {},
): OrderDraft {
  const template = options.template ?? wardrobeTemplate;
  const catalog = options.catalog ?? catalogForTemplate(template);
  const now = options.now ?? (() => new Date());
  const resolved = resolveParams(template, params).params;
  const hasDoors = result.sections.some((s) => s.doorType !== 'none');
  const doorMaterialId =
    resolved.doorMaterial === SAME_AS_CORPUS ? resolved.corpusMaterial : resolved.doorMaterial;
  const hasBack = result.panels.some((p) => p.role === 'back');

  return {
    schemaVersion: ORDER_SCHEMA_VERSION,
    productType: template.productType,
    templateVersion: template.templateVersion,
    catalogVersion: catalog.catalogVersion,
    params: resolved,
    materials: template.bazis
      ? bazisMaterials(result, catalog)
      : {
          corpus: getMaterial(catalog, resolved.corpusMaterial) ?? null,
          doors: hasDoors ? (getMaterial(catalog, doorMaterialId) ?? null) : null,
          back: hasBack
            ? (getMaterial(catalog, getStringConstant(template, 'backMaterial')) ?? null)
            : null,
        },
    doors: result.sections.map((s) => ({
      sectionIndex: s.index,
      type: s.doorType,
      leaves: result.panels
        .filter((p) => p.role === 'door' && p.sectionIndex === s.index)
        .map((p) => p.id),
    })),
    interior: result.sections.map((s) => ({
      sectionIndex: s.index,
      preset: s.preset,
      presetSource: s.presetSource,
      shelves: s.shelves,
      rails: s.rails,
      drawers: s.drawers,
      clearHangingHeightMm: s.clearHangingHeightMm,
    })),
    dimensions: result.dimensions,
    panels: result.panels,
    rails: result.rails,
    sections: result.sections,
    issues: result.issues,
    generatedAt: now().toISOString(),
  };
}
