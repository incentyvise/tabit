/**
 * The app, for "Open app". The API serves both, but the admin can also be on
 * admin.tabit.in (until the cutoff) or on its own dev server.
 */
export const pwaUrl = (import.meta.env.VITE_PWA_URL ?? window.location.origin).replace(/\/$/, "");

/** The admin's own base path ("/admin/"), from Vite's `base`. */
export const adminBase = import.meta.env.BASE_URL;
