import { PieceDrawing } from './PieceDrawing';
import { imageOf, pictureUrl } from './outsideGoods';
import type { B2bLine } from './request';
import { useLineView } from './requestState';

/** the line as it is now: its size, its inside and its colour show */
export function Thumb({ line }: { line: B2bLine }) {
  const view = useLineView(line);
  if (line.kind === 'goods') {
    const image = imageOf(line);
    return image ? <img src={pictureUrl(image, 256)} alt="" draggable={false} /> : null;
  }
  return view ? <PieceDrawing result={view.result} /> : null;
}
