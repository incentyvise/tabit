import { site } from "./config";

let stars: Promise<number | undefined> | undefined;

/** The repo's star count when the site was built. Undefined if GitHub doesn't answer, so a build never fails on it. */
export function githubStars(): Promise<number | undefined> {
  return (stars ??= load());
}

async function load(): Promise<number | undefined> {
  const repo = new URL(site.githubUrl).pathname;
  try {
    const response = await fetch(`https://api.github.com/repos${repo}`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return undefined;
    const { stargazers_count: count } = (await response.json()) as { stargazers_count?: unknown };
    return typeof count === "number" ? count : undefined;
  } catch {
    return undefined;
  }
}
