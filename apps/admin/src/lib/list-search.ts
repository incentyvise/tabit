import { z } from "zod";

/** Filters live in the URL, so a view can be reloaded, shared and left with Back. */

export const text = z
  .union([z.string(), z.number()])
  .transform(String)
  .optional()
  .catch(undefined);
export const oneOf = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values as unknown as [T[number], ...T[number][]]).optional().catch(undefined);
export const number = z.coerce.number().finite().optional().catch(undefined);

export const PAGE_SIZES = [25, 50, 100, 200] as const;
export const DEFAULT_PAGE_SIZE = 50;

export const listSearch = {
  q: text,
  page: z.number().int().min(1).optional().catch(undefined),
  size: z.number().int().min(1).max(200).optional().catch(undefined),
  dir: oneOf(["asc", "desc"]),
};

/** `YYYY-MM-DD`, both ends included, in the admin's timezone. */
export const dateSearch = {
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
};

export function pageInput(search: { page?: number; size?: number }) {
  const limit = search.size ?? DEFAULT_PAGE_SIZE;
  return { limit, offset: ((search.page ?? 1) - 1) * limit };
}

/** The first moment of `from` and the first moment after `to`. */
export function dateInput(search: { from?: string; to?: string }): { from?: Date; to?: Date } {
  const start = (day: string, add = 0) => {
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    const date = new Date(y, m - 1, d + add);
    return Number.isNaN(date.getTime()) ? undefined : date;
  };
  return {
    from: search.from ? start(search.from) : undefined,
    to: search.to ? start(search.to, 1) : undefined,
  };
}

/** A changed filter starts again at page one; empty values leave the URL. */
export function patchSearch<T extends object>(prev: T, patch: Partial<T>): T {
  const next: Record<string, unknown> = { ...prev, ...("page" in patch ? {} : { page: undefined }), ...patch };
  for (const [k, v] of Object.entries(next)) if (v === "" || v === undefined || v === null) delete next[k];
  return next as T;
}

/** For a route's `validateSearch`. As a function, so links to the page are checked against the real types. */
export const validate =
  <T extends z.ZodTypeAny>(schema: T) =>
  (search: Record<string, unknown>): z.output<T> =>
    schema.parse(search) as z.output<T>;
