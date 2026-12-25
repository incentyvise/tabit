/** The admin is served by the API at /admin, so the app is on the same origin. */
export const pwaUrl = window.location.origin;

/** The admin's own base path ("/admin/"), from Vite's `base`. */
export const adminBase = import.meta.env.BASE_URL;
