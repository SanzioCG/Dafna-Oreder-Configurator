import { Camera, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../ui/Button';
import { readPicture } from './pictureFile';
import { shows, type Pictures } from './pictures';
import type { B2bLine } from './request';
import { lineTitle } from './requestState';
import type { StudioState } from './studio';
import { studioLink } from './studioLink';
import { Thumb } from './Thumb';

/** A finished picture for every piece of furniture; the shop's goods have theirs already. */
export function PicturesStage({
  lines,
  pictures,
  studio,
}: {
  lines: B2bLine[];
  pictures: Pictures;
  studio: StudioState;
}) {
  const furniture = lines.filter((l) => l.kind !== 'goods');
  const goods = lines.length - furniture.length;
  return (
    <>
      {goods > 0 && (
        <p className="mgr-sub">{goods} ta tayyor mahsulotning rasmi saytdan olinadi.</p>
      )}
      {pictures.unkept && (
        <p className="b2b-hint" role="status">
          Brauzer rasmni saqlay olmadi. Sahifa yopilsa, uni qaytadan chiqarish kerak bo&apos;ladi.
        </p>
      )}
      <ul className="b2b-shots">
        {furniture.map((l) => (
          <Shot key={l.id} line={l} pictures={pictures} studio={studio} />
        ))}
      </ul>
    </>
  );
}

function Shot({
  line,
  pictures,
  studio,
}: {
  line: B2bLine;
  pictures: Pictures;
  studio: StudioState;
}) {
  const [refused, setRefused] = useState(false);
  const title = lineTitle(line);
  const has = pictures.of(line);
  const job = studio.of(line);
  const going = job !== null && job.state !== 'failed';
  const take = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = await readPicture(file);
      studio.drop(line.id);
      pictures.put(line.id, shows(line), data);
      setRefused(false);
    } catch {
      setRefused(true);
    }
  };
  const [says, good] = refused
    ? ['Bu fayl rasm emas. PNG yoki JPG tanlang', false]
    : job?.state === 'failed'
      ? [job.error, false]
      : job?.state === 'drawing'
        ? ['Chizilmoqda…', true]
        : job
          ? ['Navbatda…', true]
          : !has
            ? ["Rasm yo'q", false]
            : has.old
              ? ["Mebel rasmdan keyin o'zgargan", false]
              : ['Rasm tayyor', true];
  return (
    <li data-testid="b2b-shot">
      <div
        className="b2b-shot"
        data-has={has !== null || undefined}
        data-going={going || undefined}
      >
        {has ? <img src={has.data} alt={title} /> : <Thumb line={line} />}
      </div>
      <strong>{title}</strong>
      <small className={good ? 'b2b-good' : 'b2b-hint'} role="status">
        {says}
      </small>
      {has && !has.old && has.note && <small className="b2b-hint">{has.note}</small>}
      <div className="b2b-shot-acts">
        {!going && (
          <Button
            icon={<Camera className="mgr-icon" aria-hidden />}
            onClick={() => studio.add([line])}
            data-testid="b2b-shot-draw"
          >
            {has ? 'Qayta chiqarish' : 'Rasmini chiqarish'}
          </Button>
        )}
        <label className="btn btn-secondary b2b-file" title="O'zingizdagi rasmni qo'yish">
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
      <a className="mgr-link" href={studioLink(line)!} target="_blank" rel="noreferrer">
        Boshqa sahna yoki burchakda
      </a>
    </li>
  );
}
