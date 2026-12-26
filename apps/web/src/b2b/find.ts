/** ADR-048: finding a material or a product by its name, typed in Cyrillic or in Latin letters. */
const LATIN: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ғ: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  қ: 'q',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  ў: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ҳ: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

/** "Дуб Сонома", "dub sonoma" and "Дуб Cонома" with a Latin C are one */
export const fold = (s: string): string =>
  [...s.toLowerCase()]
    .map((ch) => LATIN[ch] ?? ch)
    .join('')
    .replace(/['`ʻʼ‘’]/g, '')
    .replace(/c(?!h)/g, 's')
    .replace(/x/g, 'h')
    .replace(/w/g, 'v');

/** every word typed is somewhere in the text */
export function finds(q: string, text: string): boolean {
  const where = fold(text);
  return fold(q)
    .split(/\s+/)
    .every((w) => where.includes(w));
}
