export function parseValidIanaZone(raw: string | null | undefined): string | null {
  const t = raw?.trim();
  if (!t) return null;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: t });
    return t;
  } catch {
    return null;
  }
}
