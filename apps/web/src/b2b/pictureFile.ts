/** wide enough for a printed page of an offer */
const MOST_PX = 1200;
/** a shadow fainter than this is no part of the thing (of 255) */
const FAINT = 24;

/** the part of the picture that is not empty; the whole of it when it has a background */
function filled(g: CanvasRenderingContext2D, width: number, height: number) {
  const { data } = g.getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3]! > FAINT) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
  return right < 0
    ? { x: 0, y: 0, width, height }
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * What `filled` leaves out ends in nothing, not in a line: the shadow fades before it gets there.
 * The furniture and the dark of the shadow stay as they are.
 */
export function fadeOut(data: Uint8ClampedArray) {
  for (let i = 3; i < data.length; i += 4) {
    const part = Math.max(0, Math.min(1, (data[i]! - FAINT) / (2 * FAINT)));
    if (part < 1) data[i] = data[i]! * part * part * (3 - 2 * part);
  }
}

/** The picture made small, without empty edges, on white: that is how it stands on the offer. */
export async function readPicture(file: Blob): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MOST_PX / Math.max(image.width, image.height));
  const [width, height] = [Math.round(image.width * scale), Math.round(image.height * scale)];
  const whole = document.createElement('canvas');
  Object.assign(whole, { width, height });
  const w = whole.getContext('2d', { willReadFrequently: true })!;
  w.drawImage(image, 0, 0, width, height);
  image.close();
  const part = filled(w, width, height);
  const seen = w.getImageData(0, 0, width, height);
  fadeOut(seen.data);
  w.putImageData(seen, 0, 0);
  const paper = document.createElement('canvas');
  Object.assign(paper, { width: part.width, height: part.height });
  const g = paper.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, part.width, part.height);
  g.drawImage(whole, -part.x, -part.y);
  return paper.toDataURL('image/jpeg', 0.88);
}
