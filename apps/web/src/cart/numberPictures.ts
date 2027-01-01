import type { SubmitItem } from '../lead/api';

/**
 * ADR-063: the office reads an order of several products as an album; the number on each picture is
 * its number in the text. Written when the order is sent, because the cart changes until then.
 * Anything that fails leaves the picture as it was: a picture never holds an order up.
 */
export async function numberPictures(items: SubmitItem[]): Promise<SubmitItem[]> {
  if (items.length < 2) return items;
  return Promise.all(
    items.map(async (item, i) => {
      if (!item.renderPng) return item;
      try {
        return { ...item, renderPng: await withNumber(item.renderPng, i + 1) };
      } catch {
        return item;
      }
    }),
  );
}

async function withNumber(url: string, n: number): Promise<string> {
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes]));
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return url;
  ctx.drawImage(image, 0, 0);
  image.close();
  const r = Math.round(canvas.width * 0.033);
  // inside the part every Telegram app shows when it crops an album's picture
  const at = Math.round(r * 2.15);
  ctx.fillStyle = '#2b2a28';
  ctx.beginPath();
  ctx.arc(at, at, r, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(r * 1.15)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), at, at + r * 0.06);
  return canvas.toDataURL('image/jpeg', 0.9);
}
