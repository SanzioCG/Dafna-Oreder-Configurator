import { PieceDrawing } from './PieceDrawing';
import type { B2bLine } from './request';
import { useLineView } from './requestState';
import { sitePicture } from './siteGoods';

/** the line as it is now: its size, its inside and its colour show */
export function Thumb({ line }: { line: B2bLine }) {
  const view = useLineView(line);
  if (line.kind === 'goods')
    return line.site?.image ? (
      <img src={sitePicture(line.site.image, 256)} alt="" draggable={false} />
    ) : null;
  return view ? <PieceDrawing result={view.result} /> : null;
}
