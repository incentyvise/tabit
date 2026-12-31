/**
 * Drizzle's errors quote the values of the query that failed: emails, session
 * tokens, expense descriptions. They come last, so everything after goes.
 */
export function withoutQueryValues(text: string): string {
  return text.replace(/(Failed query: [\s\S]*?)\nparams: [\s\S]*$/, "$1");
}

/** The error as it can be recorded, stack included. */
export function safeError(err: unknown): Error {
  if (!(err instanceof Error)) return new Error(withoutQueryValues(String(err)));
  const message = withoutQueryValues(err.message);
  if (message === err.message) return err;
  const safe = new Error(message);
  safe.name = err.name;
  // The stack starts with the message.
  safe.stack = err.stack?.split(err.message).join(message);
  if (safe.stack?.includes("\nparams: ")) safe.stack = withoutQueryValues(safe.stack);
  return safe;
}

/** Log fields, with the same values left out. */
export function safeFields(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      typeof value === "string" ? withoutQueryValues(value) : value instanceof Error ? String(safeError(value)) : value,
    ]),
  );
}
