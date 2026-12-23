import { createContext, useContext } from 'react';

/**
 * ADR-031: does the signed-in staff member see money (the price of an application, services, the
 * profit %)? The admin and the manager do; the assistant does not: the server leaves those out,
 * this only hides the empty fields and columns. Update 2026-12-23: an assistant does see the
 * prices of the parts (boards, edge band, hardware) and takes them from 1C, but never types one:
 * on the catalogue pages this says whether a price field may be typed in.
 */
export const MoneyContext = createContext(true);
export const useMoney = () => useContext(MoneyContext);
