import { useEffect, useState } from 'react';

const HEX = /^#[0-9a-f]{6}$/;

/** "#ABC", "abc123", " #AbC123 " -> "#aabbcc" / "#abc123"; anything else -> null */
export function normalizeHex(text: string): string | null {
  let t = text.trim().toLowerCase();
  if (!t.startsWith('#')) t = `#${t}`;
  if (/^#[0-9a-f]{3}$/.test(t)) t = `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`;
  return HEX.test(t) ? t : null;
}

/**
 * The colour of a board: the picker plus its hex code as text, so a code from a decor's
 * datasheet can be typed or pasted (the Windows picker takes it only through its own dialog).
 * A code reaches `onChange` only once it is a whole colour.
 */
export function ColorField({
  value,
  onChange,
  disabled,
  testId,
}: {
  value: string;
  onChange: (hex: string) => void;
  disabled?: boolean;
  testId?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const valid = normalizeHex(text) !== null;
  return (
    <>
      <input
        type="color"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      <input
        className={valid ? 'mgr-hex' : 'mgr-hex bad'}
        value={text}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        aria-label="Rang kodi (hex)"
        placeholder="#c8b49a"
        data-testid={testId}
        onChange={(e) => {
          setText(e.target.value);
          const hex = normalizeHex(e.target.value);
          if (hex) onChange(hex);
        }}
        onBlur={() => setText(value)}
      />
    </>
  );
}
