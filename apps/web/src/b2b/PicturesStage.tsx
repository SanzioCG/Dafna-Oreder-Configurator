import { Camera, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { readPicture } from './pictureFile';
import type { Pictures } from './pictures';
import type { B2bLine } from './request';
import { lineTitle } from './requestState';
import { studioLink } from './studioLink';
import { Thumb } from './Thumb';

/** A finished picture for every piece of furniture; the shop's goods have theirs already. */
export function PicturesStage({ lines, pictures }: { lines: B2bLine[]; pictures: Pictures }) {
  const furniture = lines.filter((l) => l.kind !== 'goods');
  const goods = lines.length - furniture.length;
  return (
    <>
      <p className="mgr-sub">
        «Rasmini chiqarish» rasm sahifasini shu mebel bilan ochadi. Tayyor rasmni kompyuterga
        saqlab, shu yerga yuklang: taklifga o&apos;zi tushadi.
        {goods > 0 && ` ${goods} ta tayyor mahsulotning rasmi saytdan olinadi.`}
      </p>
      {pictures.unkept && (
        <p className="b2b-hint" role="status">
          Brauzer rasmni saqlay olmadi. Sahifa yopilsa, uni qaytadan yuklash kerak bo&apos;ladi.
        </p>
      )}
      <ul className="b2b-shots">
        {furniture.map((l) => (
          <Shot key={l.id} line={l} pictures={pictures} />
        ))}
      </ul>
    </>
  );
}

function Shot({ line, pictures }: { line: B2bLine; pictures: Pictures }) {
  const [failed, setFailed] = useState(false);
  const title = lineTitle(line);
  const has = pictures.of(line);
  const take = async (file: File | undefined) => {
    if (!file) return;
    try {
      pictures.put(line, await readPicture(file));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return (
    <li data-testid="b2b-shot">
      <div className="b2b-shot" data-has={has !== null || undefined}>
        {has ? <img src={has.data} alt={title} /> : <Thumb line={line} />}
      </div>
      <strong>{title}</strong>
      <small className={has && !has.old ? 'b2b-good' : 'b2b-hint'} role="status">
        {failed
          ? 'Bu fayl rasm emas. PNG yoki JPG tanlang'
          : !has
            ? "Rasm yo'q"
            : has.old
              ? "Mebel rasmdan keyin o'zgargan, yangisini chiqaring"
              : 'Rasm tayyor'}
      </small>
      <div className="b2b-shot-acts">
        <a className="btn btn-secondary" href={studioLink(line)!} target="_blank" rel="noreferrer">
          <Camera className="mgr-icon" aria-hidden />
          Rasmini chiqarish
        </a>
        <label className="btn btn-secondary b2b-file">
          <Upload className="mgr-icon" aria-hidden />
          Yuklash
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label={`${title}: tayyor rasmni yuklash`}
            onChange={(e) => {
              void take(e.target.files?.[0]);
              // the same file again is a change too
              e.target.value = '';
            }}
            data-testid="b2b-shot-file"
          />
        </label>
        {has && (
          <button
            type="button"
            className="b2b-icon-btn"
            aria-label={`${title}: rasmni o'chirish`}
            title="Rasmni o'chirish"
            onClick={() => pictures.drop(line.id)}
          >
            <Trash2 className="mgr-icon" aria-hidden />
          </button>
        )}
      </div>
    </li>
  );
}
