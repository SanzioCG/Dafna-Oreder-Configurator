import {
  allMaterials,
  generate,
  getMaterial,
  resolveParams,
  wardrobeTemplate,
  type GenerateResult,
  type Params,
  type Template,
} from '@dafna/engine';
import { translate, type Lang } from '../i18n/translate';

/**
 * Human-readable summary of a configuration, for the manager (Google Sheets row, Telegram), the
 * presentation line and the customer (submitted screen). Pure: engine + dictionaries only.
 * D-8: per product (wardrobe, office pedestal, desk).
 */
export interface LeadSummary {
  /** templateId: 'wardrobe' | 'pedestal' | 'desk' */
  product: string;
  /** "Shkaf", "Ofis tumbasi", "Stol" */
  productName: string;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  /** "1360 × 1900 × 600" */
  sizeMm: string;
  /** "136 × 190 × 60 sm" */
  sizeCm: string;
  /** main decor: wardrobe / pedestal corpus, desk work top */
  corpus: string;
  /** second decor: wardrobe doors, pedestal fronts, desk legs / frame; null = none */
  door: string | null;
  /** supplier code of the two decors ("EGGER U727 ST9"), null for Dafna boards */
  corpusCode: string | null;
  doorCode: string | null;
  /** "Korpus: Белый шагрень · Eshik: Клён сахарный шампань" (labels per product) */
  colorsLine: string;
  /** wardrobe: sections + interior; pedestal: drawer layout; desk: legs */
  sections: string;
  /** wardrobe: doors per section; pedestal: base; desk: '' */
  doors: string;
}

/** whole centimetres, or a half one as Dafna writes it (MODEST's mini desk: "46,5") */
const cm = (mm: number) =>
  Math.abs(mm % 10) === 5 ? String(mm / 10).replace('.', ',') : String(Math.round(mm / 10));

export function summarizeResult(
  params: Params,
  result: GenerateResult,
  lang: Lang,
  template: Template = wardrobeTemplate,
): LeadSummary {
  const t = (key: string, values?: Record<string, string | number>) => translate(lang, key, values);
  const label = (key: string, value: string) => {
    const k = `option.${key}.${value}`;
    const s = t(k);
    return s === k ? value : s;
  };
  const decor = (id: string | undefined) => {
    const m = id ? getMaterial(allMaterials, id) : undefined;
    return m ? t(m.decorName) : (id ?? '');
  };
  const code = (id: string | undefined) => (id && getMaterial(allMaterials, id)?.code) || null;
  if (template.bazis) return bazisSummary(result, template, lang, t, decor, code, params);
  const { params: p } = resolveParams(template, params);
  const w = Number(p.width);
  const h = Number(p.height);
  const d = Number(p.depth);
  const product = template.templateId;
  const role = (r: string) => result.panels.find((x) => x.role === r)?.material;

  let mainId: string | undefined;
  let secondId: string | undefined;
  let mainLabel = t('present.corpus');
  let secondLabel = t('present.door');
  let sections: string;
  let doors: string;
  if (product === 'desk') {
    mainId = role('worktop');
    secondId = role('leg') ?? role('frame');
    mainLabel = t('present.top');
    secondLabel = t('present.legs');
    sections = label('legs', String(p.legs));
    doors = '';
  } else if (product === 'pedestal') {
    mainId = role('side');
    secondId = role('drawer_front') ?? role('door');
    secondLabel = t('present.front');
    sections = label('layout', String(p.layout));
    doors = label('pedestalBase', String(p.base));
  } else {
    mainId = role('side');
    secondId = role('door');
    const parts = result.sections.map((s) => `${s.index + 1}) ${label('interior', s.preset)}`);
    sections = `${t('c.parts', { count: result.sections.length })}: ${parts.join('; ')}`;
    doors = result.sections
      .map((s) => `${s.index + 1}) ${label('doorSection', s.doorType)}`)
      .join('; ');
  }
  const main = decor(mainId);
  const second = secondId ? decor(secondId) : null;
  return {
    product,
    productName: t(`product.${product}`),
    widthMm: w,
    heightMm: h,
    depthMm: d,
    // founder 2026-12-01: width × depth × height, as Dafna writes it
    sizeMm: `${w} × ${d} × ${h}`,
    sizeCm: `${cm(w)} × ${cm(d)} × ${cm(h)} ${t('unit.cm')}`,
    corpus: main,
    door: second,
    corpusCode: code(mainId),
    doorCode: code(secondId),
    colorsLine: [`${mainLabel}: ${main}`, ...(second ? [`${secondLabel}: ${second}`] : [])].join(
      ' · ',
    ),
    sections,
    doors,
  };
}

/**
 * ADR-025: a collection model - its name ("Garderob MODEST"), its drawn size and its decor
 * (the board's: "Kashemir", with the board's code for the office); no sections / doors lines
 * (the construction is the model's).
 */
function bazisSummary(
  result: GenerateResult,
  template: Template,
  lang: Lang,
  t: (key: string, values?: Record<string, string | number>) => string,
  decor: (id: string | undefined) => string,
  code: (id: string | undefined) => string | null,
  params: Params,
): LeadSummary {
  const dims = result.dimensions;
  // founder 2026-12-05 ("Ichki", 5.0.0): what each compartment holds -
  // "Ichki: 1) Uzun kiyimlar; 2) Javonlar"
  const chosen = template.parameters.some((p) => p.key === 'interior1');
  const fill = (preset: string) => t(`option.interior.${preset}`);
  const fills =
    chosen && result.sections.length > 0
      ? `${t('step.interior')}: ${
          result.sections.length === 1
            ? fill(result.sections[0]!.preset)
            : result.sections.map((s) => `${s.index + 1}) ${fill(s.preset)}`).join('; ')
        }`
      : '';
  // founder 2026-12-01: the shelves' / drawers' count where the model has that choice (with the
  // fills: only while a compartment holds "Javonlar")
  const shelved = !chosen || result.sections.some((s) => s.preset === 'shelves');
  const counts = (
    [
      ['shelves', 'param.shelfCount'],
      ['drawers', 'param.drawerCount'],
    ] as const
  )
    .map(([key, label]) => {
      const def = template.parameters.find((p) => p.key === key);
      if (!def || (key === 'shelves' && !shelved)) return null;
      return `${t(label)}: ${String(params[key] ?? def.default)}`;
    })
    .filter((x): x is string => x !== null);
  // ADR-042: an electric desk moves over a range; the height chosen is only the one shown
  const lift = template.bazis!.param?.lift;
  const range = lift
    ? `${t('summary.lift')}: ${cm(lift.minMm)}–${cm(lift.maxMm)} ${t('unit.cm')}`
    : '';
  const parts = [fills, ...counts, range].filter((x) => x !== '').join(' · ');
  const [w, h, d] = dims ? [dims.widthMm, dims.heightMm, dims.depthMm] : [0, 0, 0];
  const board = mainBoard(result);
  // ADR-042: the electric desk's steel frame has its own colour
  const frame = lift ? result.panels.find((p) => p.role === 'frame')?.material : undefined;
  const name = template.bazis!.names[lang] ?? template.bazis!.names.uz ?? template.templateId;
  return {
    product: template.templateId,
    productName: name,
    widthMm: w,
    heightMm: h,
    depthMm: d,
    // ADR-042: the electric desk is ordered by its top; its height range is in `sections`
    sizeMm: lift ? `${w} × ${d}` : `${w} × ${d} × ${h}`,
    sizeCm: `${[w, d, ...(lift ? [] : [h])].map(cm).join(' × ')} ${t('unit.cm')}`,
    corpus: decor(board),
    door: frame ? decor(frame) : null,
    corpusCode: code(board),
    doorCode: null,
    colorsLine: [
      `${t(frame ? 'param.topMaterial' : 'param.decor')}: ${decor(board)}`,
      ...(frame ? [`${t('param.frameColor')}: ${decor(frame)}`] : []),
    ].join(' · '),
    sections: parts,
    doors: '',
  };
}

/** ADR-025: a collection model's board - the one with the most area (the HDF back aside) */
export function mainBoard(result: GenerateResult): string | undefined {
  const area = new Map<string, number>();
  for (const p of result.panels)
    if (p.role !== 'back' && p.role !== 'drawer_bottom' && p.role !== 'frame')
      area.set(p.material, (area.get(p.material) ?? 0) + p.lengthMm * p.widthMm);
  return [...area].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function summarizeParams(
  params: Params,
  lang: Lang = 'uz',
  template: Template = wardrobeTemplate,
): LeadSummary {
  return summarizeResult(params, generate(template, params), lang, template);
}
