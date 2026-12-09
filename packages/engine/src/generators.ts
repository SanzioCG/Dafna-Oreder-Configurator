/**
 * D-8 / ADR-025: every generator besides the wardrobe's registers itself when its module loads.
 * ADR-029: imported for that side effect by index.ts (the browser) and regenerate.ts (the server),
 * and listed under "sideEffects" in package.json so a bundler never drops it.
 */
import './bazisModel.js';
import './bazisParam.js';
import './desk.js';
import './pedestal.js';
