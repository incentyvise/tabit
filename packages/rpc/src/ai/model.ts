import { openrouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";

/** OpenRouter model id. */
export const AI_MODEL = "google/gemini-2.5-flash-lite";

/** The key comes from OPENROUTER_API_KEY, read on each call. */
export function aiModel(id = AI_MODEL): LanguageModel {
  return openrouter(id, {
    // Only use a provider that enforces our JSON schema, rather than one that ignores it.
    provider: { require_parameters: true },
  });
}
