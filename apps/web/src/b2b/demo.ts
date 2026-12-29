/**
 * ADR-056: /b2b?namoyish=1, the whole way from a customer to an agreed offer shown to people.
 * Nothing of it touches the real work: its requests and pictures are kept under names of their
 * own, prices that are missing are made up by the server for the answer only, and nothing is
 * saved for the office. The address alone decides it, so a reload stays in it.
 */
export const DEMO = 'namoyish';
export const DEMO_URL = `/b2b?${DEMO}=1`;
export const isDemo = () => new URLSearchParams(window.location.search).get(DEMO) === '1';
/** on the offer itself, so that a paper of the demo is not taken for a real one */
export const DEMO_MARK = 'Namuna. Narxlari haqiqiy emas';
/** the name a thing is kept under in this browser */
export const keptAs = (name: string) => (isDemo() ? `${name}-${DEMO}` : name);
