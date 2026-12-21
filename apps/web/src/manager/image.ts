/**
 * D-21: a decor photo is shrunk in the browser before upload (≤ 2048 px on the long side, JPEG):
 * a phone photo or a supplier scan of several MB becomes a few hundred KB, enough for the 3D
 * view and quick to load on the kiosk.
 */
export const TEXTURE_MAX_PX = 2048;

export async function shrinkImage(file: Blob, maxPx = TEXTURE_MAX_PX): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxPx / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', 0.85),
  );
}

/** sRGB channel (0..1) -> linear light */
function linear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** relative luminance (linear, 0..1) of an sRGB colour given as 0..255 channels */
export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255);
}

/** relative luminance of a '#rrggbb' colour; null if it is not one */
export function hexLuminance(hex: string): number | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return null;
  return luminance(parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16));
}

/**
 * ADR-039: a decor photo whose average brightness is well below the material's catalogue colour
 * (dark, shaded or unevenly lit) makes the board look almost black in 3D. Below 60 % of the
 * colour's luminance the manager is warned (the upload still goes through).
 */
export const DARK_PHOTO_RATIO = 0.6;

export function darkPhotoWarning(photoLuminance: number | null, colorHex: string): string | null {
  const target = hexLuminance(colorHex);
  if (photoLuminance === null || target === null || target <= 0) return null;
  if (photoLuminance >= target * DARK_PHOTO_RATIO) return null;
  const pct = Math.round((1 - photoLuminance / target) * 100);
  return (
    `Rasm material rangidan ${pct}% to'qroq: 3D'da deyarli qora ko'rinishi mumkin. ` +
    'Tekis, soyasiz yoritilgan rasm yuklang yoki material rangini tekshiring.'
  );
}

/** average relative luminance of an image (measured on a 64 px copy); null if unreadable */
export async function averageLuminance(file: Blob): Promise<number | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, size, size);
    bitmap.close();
    const data = ctx.getImageData(0, 0, size, size).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += luminance(data[i]!, data[i + 1]!, data[i + 2]!);
    return sum / (data.length / 4);
  } catch {
    return null;
  }
}
