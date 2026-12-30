/**
 * The site's own 3D model of each piece of a render job, as plain data for Blender (render.py).
 * The viewer's <Wardrobe3D> is mounted without a browser and its meshes are read out, so a picture
 * shows the same boards, bands, rails and lifting frame as the configurator.
 *
 *   node geometry.mjs <job.json> <out.json>
 *   node geometry.mjs --catalog <out.json>      the models, sizes and decors that can be asked for
 */
import {
  allMaterials,
  applyCatalogExtension,
  b2bModel,
  catalogExtension,
  currentTemplate,
  defaultParams,
  FAMILY_MODELS,
  generate,
  getMaterial,
  textureFor,
  type CatalogExtension,
  type Panel,
  type Params,
} from '@dafna/engine';
import { createRoot, extend, flushSync, type RootState } from '@react-three/fiber';
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import {
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  type BufferGeometry,
  type Material,
  type Mesh,
} from 'three';
import { materialFor, textureSizeFor } from '../../apps/web/src/viewer/materials';
import { b2bCatalog, b2bPicture, type PictureItem } from '../../apps/web/src/b2b/picture';
import { DOOR_OPEN_DEG, openAngles } from '../../apps/web/src/viewer/doorSwing';
import { panelBox } from '../../apps/web/src/viewer/mechanisms';
import { Wardrobe3D } from '../../apps/web/src/viewer/Wardrobe3D';
import { translate } from '../../apps/web/src/i18n/translate';

interface JobItem extends Omit<PictureItem, 'params'> {
  params?: Params;
}

extend(THREE as never);

/** a mistake in the job, shown to the person as it is */
class JobError extends Error {}

// the viewer asks the page for pictures it would paint on; here nothing is painted
Object.assign(globalThis, {
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  document: {
    createElement: () => ({ getContext: () => null }),
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }),
  },
});

/** what react-three-fiber asks of a canvas and a renderer when nothing is drawn */
function headless() {
  const canvas = {
    width: 100,
    height: 100,
    style: {},
    addEventListener() {},
    removeEventListener() {},
  };
  const gl = {
    domElement: canvas,
    shadowMap: {},
    xr: { addEventListener() {}, removeEventListener() {} },
    render() {},
    setPixelRatio() {},
    setSize() {},
    dispose() {},
    forceContextLoss() {},
    renderLists: { dispose() {} },
  };
  return { canvas, gl };
}

async function sceneOf(
  panels: Panel[],
  rails: Parameters<typeof Wardrobe3D>[0]['rails'],
  doorsOpen: boolean,
) {
  const { canvas, gl } = headless();
  const root = createRoot(canvas as unknown as HTMLCanvasElement);
  await root.configure({
    frameloop: 'never',
    size: { width: 100, height: 100, top: 0, left: 0 },
    gl: gl as never,
  });
  let store: { getState(): RootState } | undefined;
  flushSync(() => {
    store = root.render(<Wardrobe3D panels={panels} rails={rails} doorsOpen={doorsOpen} />);
  });
  const { scene, advance } = store!.getState();
  // the viewer swings its doors from frame to frame: one frame puts them where they belong
  if (doorsOpen) advance(0);
  scene.updateMatrixWorld(true);
  return scene;
}

/** decor boards carry their material id as the name (see `tag`), other parts their colour */
function look(material: Material) {
  const m = material as MeshStandardMaterial;
  return {
    decor: m.name || null,
    color: `#${m.color.getHexString()}`,
    // a band, joint or raw edge is the board's material made darker (viewer/materials.ts)
    shade: m.name ? m.color.r / Math.max(1e-6, materialFor(m.name).color.r) : 1,
    roughness: m.roughness ?? 1,
    metalness: m.metalness ?? 0,
  };
}

/** the viewer's UVs are shares of the decor photo's real size (ADR-040): back to mm of board */
function uvInMm(g: BufferGeometry, decor: string) {
  if (!decor || !g.getAttribute('uv')) return null;
  const { widthMm, heightMm } = textureSizeFor(decor);
  return Array.from(g.getAttribute('uv').array, (v, i) => v * (i % 2 === 0 ? widthMm : heightMm));
}

function meshData(mesh: Mesh) {
  const g: BufferGeometry = mesh.geometry;
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const count = g.getAttribute('position').count;
  const index = g.index ? Array.from(g.index.array) : Array.from({ length: count }, (_, i) => i);
  return {
    matrix: new Matrix4().copy(mesh.matrixWorld).transpose().elements,
    position: Array.from(g.getAttribute('position').array),
    normal: Array.from(g.getAttribute('normal').array),
    uv: uvInMm(g, (materials[0] as MeshStandardMaterial).name),
    index,
    // a group's `materialIndex` points into `materials`
    groups: materials.length > 1 ? g.groups : [{ start: 0, count: index.length, materialIndex: 0 }],
    materials: materials.map(look),
  };
}

async function pieceOf(item: JobItem) {
  const own = b2bModel(item.model);
  if (own) {
    const piece = b2bPicture(item);
    if (!piece) throw new JobError(`${own.name}: o'lchami yoki bo'limlari to'g'ri kelmaydi`);
    return piece;
  }
  const template = currentTemplate(item.model);
  if (!template)
    throw new JobError(
      `"${item.model}" modeli yo'q. Bor modellar: ${FAMILY_MODELS.map((m) => m.templateId).join(', ')}`,
    );
  for (const [key, value] of Object.entries(item.params ?? {})) {
    const def = template.parameters.find((p) => p.key === key);
    if (!def)
      throw new JobError(
        `${item.model}: "${key}" degan parametr yo'q. Borlari: ${template.parameters.map((p) => p.key).join(', ')}`,
      );
    if (def.type === 'int' && (Number(value) < def.min! || Number(value) > def.max!))
      throw new JobError(`${item.model}: ${key} ${def.min}–${def.max} oralig'ida bo'lishi kerak`);
  }
  const params = { ...defaultParams(template), ...item.params };
  const result = generate(template, params);
  const errors = result.issues.filter((i) => i.severity === 'error');
  if (errors.length > 0)
    throw new JobError(`${item.model}: ${errors.map((i) => i.code).join(', ')}`);

  const decors = new Set(result.panels.map((p) => p.material));
  // clones (bands, joints, the lift desk's top) keep the name
  for (const id of decors) materialFor(id).name = id;
  const panels =
    item.doors === 'hidden' ? result.panels.filter((p) => p.role !== 'door') : result.panels;
  const open = item.doors === 'open';
  const scene = await sceneOf(panels, result.rails, open);
  const meshes: ReturnType<typeof meshData>[] = [];
  scene.traverseVisible((o) => {
    const mesh = o as Mesh;
    // no outlines (lines), no painted gap shade behind closed doors: real light makes that dark
    if (!mesh.isMesh || 'isLineSegments2' in o || mesh.geometry instanceof PlaneGeometry) return;
    meshes.push(meshData(mesh));
  });

  if (meshes.length === 0) throw new Error(`${item.model}: the 3D model is empty`);

  const angles = openAngles(panels);
  const boxes = panels.map((p) => ({
    id: p.id,
    role: p.role,
    material: p.material,
    hingeSide: p.hingeSide ?? null,
    // degrees: how far a door opens, and whether it stands open now
    ...(p.role === 'door' && { swing: angles.get(p.id) ?? DOOR_OPEN_DEG, open }),
    ...panelBox(p),
  }));
  const span = (axis: 0 | 1 | 2) => Math.max(...boxes.map((b) => b.max[axis]));
  return {
    model: item.model,
    kind: template.productType,
    params,
    size: [span(0), span(1), span(2)],
    boxes,
    /** the decor the customer chose: `material` of the job replaces it */
    decor: typeof params.decor === 'string' ? params.decor : null,
    handles: result.hardware.some((h) => h.ref === 'handle_rim_160'),
    /** hanging rails, for the page's own 3D view; `meshes` has them too */
    rails: result.rails.map((r) => ({
      at: r.position,
      radius: r.diameterMm / 2,
      length: r.lengthMm,
      axis: r.axis ?? 'x',
    })),
    meshes,
  };
}

/** what the staff page offers: the models with their sizes, and the boards of the catalogue */
function catalog() {
  const models = FAMILY_MODELS.map(({ templateId }) => {
    const template = currentTemplate(templateId)!;
    return {
      id: templateId,
      name: template.bazis?.names.uz ?? templateId,
      kind: template.productType,
      collection: template.bazis?.family ?? '',
      decor: defaultParams(template).decor ?? null,
      sizes: template.parameters
        .filter((p) => p.type === 'int' && ['width', 'depth', 'height'].includes(p.key))
        .map((p) => ({ key: p.key, min: p.min, max: p.max, step: p.step, default: p.default })),
      /** what else a job may set: the inside, the decor */
      more: template.parameters
        .map((p) => p.key)
        .filter((key) => !['width', 'depth', 'height'].includes(key)),
    };
  });
  const decors = allMaterials.materials
    .filter((m) => m.customerVisible && m.kind !== 'metal')
    .map((m) => ({
      id: m.id,
      name: translate('uz', m.decorName),
      code: m.code ?? '',
      color: m.colorHex,
      photo: textureFor(m.id)?.url ?? null,
    }));
  return { models: [...models, ...b2bCatalog()], decors };
}

const [jobPath, outPath] = process.argv.slice(2);
if (jobPath === '--catalog') {
  writeFileSync(outPath!, JSON.stringify(catalog()));
  process.exit(0);
}
try {
  const job = JSON.parse(readFileSync(jobPath!, 'utf8')) as {
    items?: JobItem[];
    catalog?: CatalogExtension | null;
  };
  // the office's own boards and photos, as on the site
  if (job.catalog) applyCatalogExtension(job.catalog);
  const pieces = [];
  for (const item of job.items ?? []) pieces.push(await pieceOf(item));
  const added = catalogExtension().materials.map((m) => getMaterial(allMaterials, m.id)!);
  const palette = Object.fromEntries(
    [...allMaterials.materials, ...added].map((m) => [
      m.id,
      {
        name: translate('uz', m.decorName),
        color: m.colorHex,
        kind: m.kind,
        wood: m.group === 'wood',
        photo: textureFor(m.id) ?? null,
      },
    ]),
  );
  writeFileSync(outPath!, JSON.stringify({ pieces, palette }));
  process.exit(0);
} catch (e) {
  if (!(e instanceof JobError)) throw e;
  console.error(e.message);
  process.exit(2);
}
