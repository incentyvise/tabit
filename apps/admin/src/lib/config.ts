/**
 * The app, for "Open app". The API serves both, but the admin can also be on
 * admin.tabit.in (until the cutoff) or on its own dev server.
 */
export const pwaUrl = (import.meta.env.VITE_PWA_URL || window.location.origin).replace(/\/$/, "");

/**
 * Tab is AGPL-3.0: whoever uses it over a network must be offered the source of
 * the version they use. If you run a changed version, link your own source here
 * and in apps/pwa/src/config.ts.
 */
export const sourceUrl = "https://github.com/incentyvise/tabit";

/** The admin's own base path ("/admin/"), from Vite's `base`. */
export const adminBase = import.meta.env.BASE_URL;
