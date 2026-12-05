/** Pure translation (no React): shared by the app, the API (server/) and tests. */
import { ru } from './ru';
import { uz, type Messages } from './uz';

export type Lang = 'uz' | 'ru';
export const LANGS: Lang[] = ['uz', 'ru'];
const DICTS: Record<Lang, Messages> = { uz, ru };

export type TranslateValues = Record<string, string | number | boolean | undefined>;
export type Translate = (key: string, values?: TranslateValues) => string;

/**
 * Figma B7 (2026-12-05): a number's plural form - with a numeric `count`, "<key>.one" / ".few" /
 * ".many" (Intl.PluralRules of the language) is used when the dictionary has it: "3 размера",
 * "240 размеров".
 */
function pluralKey(lang: Lang, key: string, dict: Record<string, string>, count: unknown) {
  if (typeof count !== 'number') return key;
  const form = `${key}.${new Intl.PluralRules(lang).select(count)}`;
  return form in dict ? form : key;
}

export function translate(lang: Lang, key: string, values?: TranslateValues): string {
  const dict = DICTS[lang] as Record<string, string>;
  const k = pluralKey(lang, key, dict, values?.count);
  const template = dict[k] ?? (uz as Record<string, string>)[k] ?? key;
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const v = values[name];
    return v === undefined ? match : String(v);
  });
}
