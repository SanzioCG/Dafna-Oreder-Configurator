import { getMaterial } from './catalog.js';
import { makeIssue, resolveParams } from './params.js';
import { registerGenerator } from './registry.js';
import type {
  BazisSize,
  Dimensions,
  GenerateResult,
  Issue,
  MaterialCatalog,
  Panel,
  Params,
  Template,
} from './types.js';

export const BAZIS_GENERATOR = 'bazis-model-v1';

/**
 * ADR-025: a model of one of Dafna's families, read from its Bazis files
 * (tools/bazis/import_family.py). The construction never changes: the `size` parameter picks one
 * of the sizes Dafna drew, and that size's boards (sizes, places, edge bands) and hardware come
 * out exactly as in its file; nothing is computed. The `decor` parameter has one option until a
 * family's second decor arrives as its own files.
 *
 * FROZEN (ADR-011): once an application uses this generator, its behaviour never changes; a
 * change is a new generator id.
 */
export function bazisSize(template: Template, params: Params): BazisSize | undefined {
  return template.bazis?.sizes.find((s) => s.id === params.size);
}

function validateBazis(params: unknown, template: Template, catalog: MaterialCatalog): Issue[] {
  if (!template.bazis) {
    return [
      makeIssue('UNSUPPORTED_TEMPLATE', 'error', undefined, { generator: template.generator }),
    ];
  }
  const resolved = resolveParams(template, params);
  if (resolved.issues.some((i) => i.severity === 'error')) return resolved.issues;
  const issues = [...resolved.issues];
  const size = bazisSize(template, resolved.params);
  if (!size) {
    issues.push(
      makeIssue('INVALID_OPTION', 'error', 'size', { value: String(resolved.params.size) }),
    );
    return issues;
  }
  for (const id of new Set(size.panels.map((p) => p.material))) {
    if (!getMaterial(catalog, id)) {
      issues.push(makeIssue('MATERIAL_UNKNOWN', 'error', 'size', { material: id }));
    }
  }
  return issues;
}

const copy = (p: Panel): Panel => JSON.parse(JSON.stringify(p)) as Panel;

function generateBazis(
  template: Template,
  params: unknown,
  catalog: MaterialCatalog,
): GenerateResult {
  const issues = validateBazis(params, template, catalog);
  if (issues.some((i) => i.severity === 'error')) {
    return { panels: [], rails: [], sections: [], issues, dimensions: null };
  }
  const size = bazisSize(template, resolveParams(template, params).params)!;
  const panels = size.panels.map(copy);
  const bottomOf = (p: Panel) =>
    p.position[1] -
    (p.rotation[2] === 90 ? p.lengthMm : p.rotation[0] === 90 ? p.widthMm : p.thicknessMm) / 2;
  const floor = Math.min(...panels.map(bottomOf));
  const back = panels.find((p) => p.role === 'back');
  const door = panels.find((p) => p.role === 'door' || p.role === 'drawer_front');
  const dimensions: Dimensions = {
    widthMm: size.widthMm,
    heightMm: size.heightMm,
    depthMm: size.depthMm,
    carcassHeightMm: Math.round((size.heightMm - floor) * 10) / 10,
    carcassDepthMm: size.depthMm,
    backThicknessMm: back?.thicknessMm ?? 0,
    doorThicknessMm: door?.thicknessMm ?? 0,
    doorGapFrontMm: 0,
    plinthHeightMm: 0,
  };
  return {
    panels,
    rails: [],
    sections: [],
    issues,
    dimensions,
    hardware: size.hardware.map((h) => ({ ...h })),
  };
}

registerGenerator(BAZIS_GENERATOR, { validate: validateBazis, generate: generateBazis });
