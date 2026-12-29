/**
 * Founder 2026-12-25: "Дуб Сонома" did not find ЛДСП Ультрадекор 4,575 Дуб Cонома - that name has a
 * Latin "C" (the same key as the Cyrillic one), and 1C compares letters exactly, capitals too. A
 * search therefore asks 1C for the parts of the words those slips do not touch, and keeps the
 * names that match with the look-alike letters, capitals and ё / е taken as one. Pure text.
 */
const LATIN = 'abcehkmoptxy';
const CYRILLIC = 'авсенкмортху';
const swap = (s: string, from: string, to: string) =>
  [...s].map((ch) => (from.includes(ch) ? to[from.indexOf(ch)]! : ch)).join('');

/** capitals, ё and Latin look-alikes taken as one: "Cонома" = "Сонома" = "сонома" */
export const foldText = (s: string): string =>
  swap(s.toLowerCase().replace(/ё/g, 'е'), LATIN, CYRILLIC);

/** a code with its look-alike letters all Cyrillic / all Latin: 1C has "0101 PE" typed both ways */
export function codeSpellings(code: string): string[] {
  const up = code.toUpperCase();
  return [
    ...new Set([
      code,
      up,
      swap(up, LATIN.toUpperCase(), CYRILLIC.toUpperCase()),
      swap(up, CYRILLIC.toUpperCase(), LATIN.toUpperCase()),
    ]),
  ];
}

/**
 * What 1C is asked for one word, any of them: the word without its first letter (the capital, and
 * where a Latin "C" slips in), its digits only ("18MM" is typed in both alphabets), never the ё.
 */
export function wordParts(word: string): string[] {
  const digits = /^\d[\d.,]*/.exec(word)?.[0];
  if (digits) return [digits.length > 1 ? digits.replace(/[.,]$/, '') : word];
  if (word.length < 3) return [...new Set([...codeSpellings(word), word.toLowerCase()])];
  const part = word
    .slice(1)
    .split(/ё/i)
    .reduce((a, b) => (b.length > a.length ? b : a));
  return [...new Set([part, part.toLowerCase(), part.toUpperCase()])];
}

/** the item is what was asked for: every word in its name, or exactly its article */
export function matchesSearch(words: string[], item: { name: string; article: string }): boolean {
  const name = foldText(item.name);
  return (
    words.every((w) => name.includes(foldText(w))) ||
    (item.article !== '' && foldText(item.article) === foldText(words.join(' ')))
  );
}

/** what is known of a part's 1C item: its article, or its name there; `words` = all in the name */
export interface ErpWant {
  id: string;
  article?: string;
  name?: string;
  words?: string[];
}
