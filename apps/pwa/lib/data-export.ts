import { trackEvent } from "@/lib/analytics";
import { holdUpdates } from "@/lib/update-guard";
import { isNetworkError, OFFLINE_MESSAGE } from "@/lib/network-error";

/** File name from a Content-Disposition header, preferring the UTF-8 form. */
export function fileNameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8 = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      // fall through to the plain form
    }
  }
  const plain = header.match(/filename="?([^";]+)"?/i);
  return plain?.[1] ?? fallback;
}

/**
 * Download an export file from the API (`/export` or `/export/tabs/:id`).
 * Returns an error message, or null when the file was handed to the browser.
 */
export async function downloadExport(path: string, fallbackName: string): Promise<string | null> {
  const release = holdUpdates();
  try {
    return await fetchAndSave(path, fallbackName);
  } finally {
    release();
  }
}

async function fetchAndSave(path: string, fallbackName: string): Promise<string | null> {
  let res: Response;
  try {
    // Same base as the RPC client: empty in dev, where Vite proxies to the API.
    const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
    res = await fetch(`${base}${path}`, { credentials: "include" });
  } catch (err) {
    return isNetworkError(err) ? OFFLINE_MESSAGE : "Couldn't download your data. Try again.";
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return body?.error ?? "Couldn't download your data. Try again.";
  }

  trackEvent("data_exported", { scope: path === "/export" ? "account" : "tab" });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileNameFromDisposition(res.headers.get("Content-Disposition"), fallbackName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser time to start the download before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return null;
}
