import { brandItem, extensionBrand, hardwarePhoto } from '@dafna/engine';
/**
 * D-10b: a picture of each mechanism on its brand option, so the customer sees what goes into the
 * cabinet. Photos live in apps/web/public/hardware/ and are listed in PHOTOS; where none is
 * listed, a drawn sketch of the mechanism type is shown (cup hinge / damper / side-mounted ball-bearing slide / hidden under-mount slide).
 */

export type MechKind = 'hinge' | 'slide';

export interface Photo {
  src: string;
  /** shown on hover; licence credit for sample photos (public/hardware/CREDITS.md) */
  credit?: string;
}

/**
 * "<kind>-<brand>" -> photo. Replace with Dafna's own product photos when they arrive; until then
 * generic, freely licensed sample photos of the mechanism type (no free photo of a ball-bearing
 * or under-mount slide was found, so slides keep the sketch).
 */
export const PHOTOS: Record<string, Photo> = {
  'hinge-strax': {
    src: '/hardware/hinge-standard.jpg',
    credit: 'Foto: Pavel Krok, CC BY-SA 2.5 (Wikimedia Commons)',
  },
  'hinge-hettich': {
    src: '/hardware/hinge-soft-close.webp',
    credit: 'Foto: YergoX, CC0 (Wikimedia Commons)',
  },
};

export function mechPhoto(kind: MechKind, brand: string): Photo | null {
  return PHOTOS[`${kind}-${brand}`] ?? null;
}

const AMBER = '#ffad1f';
const METAL = '#9aa3ad';
const DARK = '#4a525b';
const WOOD = '#d9c4a3';

function HingeSketch({ soft }: { soft: boolean }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      {/* door edge with the 35 mm cup */}
      <rect x="6" y="10" width="14" height="44" rx="2" fill={WOOD} />
      <circle cx="20" cy="32" r="10" fill={METAL} stroke={DARK} strokeWidth="2" />
      <circle cx="20" cy="32" r="5" fill={DARK} />
      {/* arm to the mounting plate */}
      <rect
        x="22"
        y="27"
        width="28"
        height="10"
        rx="3"
        fill={AMBER}
        stroke={DARK}
        strokeWidth="1.5"
      />
      <rect
        x="46"
        y="20"
        width="10"
        height="24"
        rx="2"
        fill={METAL}
        stroke={DARK}
        strokeWidth="1.5"
      />
      {soft && (
        // the soft-close damper in the arm
        <rect x="27" y="29.5" width="14" height="5" rx="2.5" fill={DARK} />
      )}
    </svg>
  );
}

function SlideSketch({ hidden }: { hidden: boolean }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      {/* drawer box seen from the front: sides + bottom */}
      <rect x="12" y="16" width="40" height="28" rx="2" fill={WOOD} />
      <rect x="16" y="20" width="32" height="22" fill="#fff" opacity="0.7" />
      {hidden ? (
        // under-mount: two runners under the bottom
        <>
          <rect
            x="14"
            y="46"
            width="12"
            height="6"
            rx="1.5"
            fill={AMBER}
            stroke={DARK}
            strokeWidth="1.5"
          />
          <rect
            x="38"
            y="46"
            width="12"
            height="6"
            rx="1.5"
            fill={AMBER}
            stroke={DARK}
            strokeWidth="1.5"
          />
        </>
      ) : (
        // side-mounted ball-bearing runners beside the sides
        <>
          <rect
            x="4"
            y="24"
            width="6"
            height="14"
            rx="1.5"
            fill={AMBER}
            stroke={DARK}
            strokeWidth="1.5"
          />
          <rect
            x="54"
            y="24"
            width="6"
            height="14"
            rx="1.5"
            fill={AMBER}
            stroke={DARK}
            strokeWidth="1.5"
          />
          <circle cx="7" cy="28" r="1.4" fill={DARK} />
          <circle cx="7" cy="34" r="1.4" fill={DARK} />
          <circle cx="57" cy="28" r="1.4" fill={DARK} />
          <circle cx="57" cy="34" r="1.4" fill={DARK} />
        </>
      )}
    </svg>
  );
}

export function MechPhoto({
  kind,
  brand,
  item: id,
  alt,
}: {
  kind: MechKind;
  brand: string;
  /** the very item shown, where the brand stands only for how it closes */
  item?: string;
  alt: string;
}) {
  // D-33: a photo the manager uploaded for a mechanism added on the manager page
  // founder 2026-12-30: or for a built-in one
  const own = hardwarePhoto(id ?? brandItem(kind, brand)?.id ?? '');
  const photo = own ? { src: own } : mechPhoto(kind, brand);
  // D-20: a brand added on the manager page draws as its soft-close flag says
  // D-28: soft close / hidden slide from the hardware catalog (D-20: or the manager's own brand)
  const item = brandItem(kind, brand);
  const soft = item?.softClose === true || extensionBrand(kind, brand)?.softClose === true;
  const hidden = item ? item.slideMount === 'under' : soft;
  return (
    <span className="mech-photo" data-testid={`mech-photo-${kind}-${brand}`}>
      {photo ? (
        <img src={photo.src} alt={alt} title={photo.credit} loading="lazy" />
      ) : kind === 'hinge' ? (
        <HingeSketch soft={soft} />
      ) : (
        <SlideSketch hidden={hidden} />
      )}
    </span>
  );
}
