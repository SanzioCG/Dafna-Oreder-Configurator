import { createContext, useContext } from 'react';

/**
 * ADR-031: does the signed-in staff member see money (prices, services, profit %)? The admin and
 * the manager do; the assistant does not. The server already leaves the amounts out (every price
 * comes as 0 / null); this only hides the empty price fields and columns.
 */
export const MoneyContext = createContext(true);
export const useMoney = () => useContext(MoneyContext);
