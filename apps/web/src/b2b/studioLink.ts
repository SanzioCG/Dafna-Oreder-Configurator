import { b2bModel } from '@dafna/engine';
import type { PictureItem } from './picture';
import type { B2bLine } from './request';

/** the picture studio's staff page (tools/render/cloud), with a password of its own */
export const STUDIO_URL = 'https://sanziocg--dafna-render.modal.run/';

/** the line's furniture as the studio takes it; null = a bought-in thing, it has no 3D model */
export function studioItem(line: B2bLine): PictureItem | null {
  if (line.kind === 'goods') return null;
  if (line.kind === 'site') {
    const { decor } = line.params;
    return {
      model: line.templateId,
      params: line.params,
      ...(typeof decor === 'string' && { material: decor }),
    };
  }
  const { model, width, depth, height, body, front, top, ...build } = line.piece;
  const params = { width, depth, height };
  const { shape } = b2bModel(model)!;
  // a table without boards between its legs is its top alone
  if (shape === 'metal' && !build.panels) return { model, params, build, material: top };
  return { model, params, build, material: body, front, top };
}

/** after the `#`: the furniture stays in the browser, and the address says nothing of the customer */
export function studioLink(line: B2bLine): string | null {
  const item = studioItem(line);
  return item && `${STUDIO_URL}#mebel=${encodeURIComponent(JSON.stringify(item))}`;
}
