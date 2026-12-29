/**
 * User 2026-12-23: "frent plyonkalari qo'shilmasin". 1C sells one decor as a board, a film (Frente,
 * ПВХ), an edge band, a work top and a facade, often under the same name and article. Only a board
 * of the right type may become a decor or give a board its price. Used by the page and the server.
 */
export type BoardType = 'ldsp' | 'mdf' | 'hdf';

/** ("ЛДСП … Белый фасадный" is a board) */
const NOT_BOARD = /пл[её]нк|frente|френте?(?![а-яё])|кромк|столешниц|фасад(?!н)|hpl|пластик/i;
/** (ЛМДФ / ЛХДФ hold МДФ / ХДФ) */
const TYPES: [BoardType, RegExp][] = [
  ['hdf', /хдф|двп|hdf/i],
  ['mdf', /мдф|mdf/i],
  ['ldsp', /дсп|ldsp/i],
];
/** the 1C search of a board of ours: only its type */
export const boardSub = (kind?: string): BoardType | undefined =>
  kind === 'ldsp' || kind === 'mdf' || kind === 'hdf' ? kind : undefined;
const typeIn = (s: string) => TYPES.find(([, re]) => re.test(s))?.[0] ?? null;

/** a film, an edge band, a work top, a facade: never a board, whatever its decor */
export const notBoard = (name: string): boolean => NOT_BOARD.test(name);

/**
 * The board a 1C item is, by its name, else by its folder in 1C (a film may be named by its decor
 * alone); null = not a board, or nothing says it is one.
 */
export const boardType = (name: string, kind = ''): BoardType | null =>
  notBoard(name) ? null : (typeIn(name) ?? (NOT_BOARD.test(kind) ? null : typeIn(kind)));
