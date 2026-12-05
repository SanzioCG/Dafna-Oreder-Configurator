/**
 * Founder 2026-12-05 (Figma B4): a drawn picture of the clothes' hanger until Dafna's photos
 * arrive - a pull-out hanger (a bar on a profile under the shelf, pulled to the front) or a round
 * rail across the compartment on two flanged holders.
 */
const METAL = '#9aa3ad';
const DARK = '#4a525b';
const WOOD = '#d9c4a3';
const AMBER = '#ffad1f';

export function HangerPicture({ kind }: { kind: 'pullout' | 'rail' }) {
  return (
    <span className="mech-photo" data-testid={`mech-photo-${kind}`}>
      {kind === 'pullout' ? (
        <svg viewBox="0 0 64 64" aria-hidden="true">
          {/* the shelf seen from the side, the profile under it, the bar pulled out */}
          <rect x="6" y="10" width="52" height="6" rx="1.5" fill={WOOD} />
          <rect x="10" y="16" width="34" height="6" rx="1.5" fill={METAL} stroke={DARK} />
          <rect x="18" y="22" width="40" height="5" rx="2.5" fill={AMBER} stroke={DARK} />
          {/* a coat hanger on the bar */}
          <path
            d="M44 27v5 M44 32l-12 12h24z"
            fill="none"
            stroke={DARK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 64 64" aria-hidden="true">
          {/* the two side walls, the flanged holders and the round rail across */}
          <rect x="4" y="8" width="6" height="48" rx="1.5" fill={WOOD} />
          <rect x="54" y="8" width="6" height="48" rx="1.5" fill={WOOD} />
          <circle cx="13" cy="24" r="4" fill={METAL} stroke={DARK} />
          <circle cx="51" cy="24" r="4" fill={METAL} stroke={DARK} />
          <rect x="12" y="21.5" width="40" height="5" rx="2.5" fill={AMBER} stroke={DARK} />
          <path
            d="M32 27v5 M32 32l-12 12h24z"
            fill="none"
            stroke={DARK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}
