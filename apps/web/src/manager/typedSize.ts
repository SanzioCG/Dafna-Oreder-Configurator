import { createContext } from 'react';

/**
 * User 2026-12-23: a size typed on "Kolleksiyalar" without "+" was dropped by "Saqlash" without a
 * word. The field tells the page what stands in it: `why` = it cannot be added (the page then
 * refuses to save and says so), null = it can (leaving the field adds it).
 */
export interface TypedSize {
  /** "Kenglik 65" */
  what: string;
  why: string | null;
}
export const TypedSizeContext = createContext<(id: string, typed: TypedSize | null) => void>(
  () => {},
);
