const MIN = 5;
const MAX = 12;

/** Usernames to try for a name, best first. All satisfy the 5-12 [a-z0-9_] rule. */
export function usernameCandidates(
  name: string,
  random: () => number = Math.random,
): string[] {
  const parts = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]! : "";

  const candidates = [
    first,
    last && `${first}_${last[0]}`,
    last && `${first}_${last}`,
    last && `${first}${last}`,
  ].filter((c) => c.length >= MIN && c.length <= MAX);

  // Digits always work, including for names without any Latin letters.
  const base = (first || "friend").slice(0, MAX - 4);
  for (let i = 0; i < 3; i++) {
    const digits = String(Math.floor(random() * 9000) + 1000);
    candidates.push(base + digits);
  }
  return [...new Set(candidates)];
}
