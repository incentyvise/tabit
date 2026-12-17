import { openrouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";

/** OpenRouter model id. Run `eval:ai` before changing it: docs/ai-model-comparison.md. */
export const AI_MODEL = "deepseek/deepseek-v4.1-flash-1214";

/** The key comes from OPENROUTER_API_KEY, read on each call. */
export function aiModel(id = AI_MODEL): LanguageModel {
  return openrouter(id, {
    provider: {
      // Only hosts that enforce our JSON schema, rather than ignore it.
      require_parameters: true,
      // Never a host that trains on what people type.
      data_collection: "deny",
      // Scored about 8 points lower than other hosts on the same model.
      ignore: ["particle-ai"],
    },
    // Thinking first is slower and costs more than this job needs.
    reasoning: { effort: "none" },
    usage: { include: true },
  });
}
