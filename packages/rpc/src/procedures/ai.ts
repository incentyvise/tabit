import { z } from "zod";
import { generateText, NoObjectGeneratedError, Output } from "ai";
import { admin as adminData, tab as tabData, user as userData } from "data";
import { AI_MAX_EXPENSES, AI_TEXT_MAX, draftExpenseInputSchema, type AiParsedExpense, type DraftExpenseResult } from "models";
import { log } from "otel";
import { expenseService } from "services";
import { authed } from "../auth-middleware.js";
import { ORPCError } from "@orpc/server";
import { extractExpenses } from "../ai/extract.js";
import { requireAiAllowance } from "../ai/limits.js";
import { AI_MODEL, aiModel } from "../ai/model.js";
import { resolveDrafts, tidyDescription } from "../ai/resolve.js";
import { parseValidIanaZone } from "../request-timezone.js";
import { unwrap } from "../utils.js";

type AiOutcome = "success" | "low_confidence" | "parse_error" | "error";

function isNoObjectError(err: unknown): boolean {
  if (NoObjectGeneratedError.isInstance(err)) return true;
  return err instanceof Error && err.message.includes("No object generated");
}

const parsedExpenseSchema = z.object({
  tabId: z.string(),
  amount: z.number().positive(),
  description: z.string().min(1),
  paidById: z.string(),
  participantIds: z.array(z.string()).optional(),
  confidence: z.number().min(0).max(1),
  ambiguityReason: z.string().optional(),
});

export const aiProcedures = {
  /**
   * Reads expenses out of text for the user to check. Never saves one: the app
   * opens the draft in the normal form. Answering a question sends `parsed`
   * back, so only the first request pays for an AI call.
   */
  draftExpense: authed
    .input(draftExpenseInputSchema)
    .handler(async ({ context, input }): Promise<DraftExpenseResult> => {
      const userId = context.userId!;
      if (!input.parsed) await requireAiAllowance(userId);

      const [allTabs, me] = await Promise.all([
        tabData.getPeopleForUserTabs(userId),
        userData.getById(userId),
      ]);
      const tabs = allTabs.filter(
        (t) =>
          // An archived tab is never guessed, only used when it was picked.
          (!t.archivedAt || t.id === input.tabId) &&
          t.people.length > 1 &&
          t.people.some((p) => p.userId === userId),
      );
      if (tabs.length === 0) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Add a friend or create a tab first to add expenses.",
        });
      }
      const timeZone =
        parseValidIanaZone(input.timeZone) ?? parseValidIanaZone(me?.timezone) ?? "UTC";
      const now = new Date();

      const resolve = (parsed: AiParsedExpense[]) =>
        resolveDrafts(parsed, {
          userId,
          tabs,
          defaultTabId: input.tabId,
          timeZone,
          now,
          answers: input.answers ?? {},
        });

      let parsed = input.parsed;
      if (!parsed) {
        const startedAt = Date.now();
        const record = (
          outcome: AiOutcome,
          extra?: { usage?: { inputTokens?: number; outputTokens?: number }; errorMessage?: string },
        ) => {
          void adminData
            .recordAiUsage({
              userId,
              feature: "draft_expense",
              outcome,
              model: AI_MODEL,
              inputChars: input.text.length,
              inputTokens: extra?.usage?.inputTokens ?? null,
              outputTokens: extra?.usage?.outputTokens ?? null,
              latencyMs: Date.now() - startedAt,
              errorMessage: extra?.errorMessage?.slice(0, 500) ?? null,
            })
            .catch((err) => log("warn", "Failed to record AI usage", { error: String(err) }));
        };
        const notUnderstood = () =>
          new ORPCError("BAD_REQUEST", {
            message: "I couldn't find an expense in that. Try something like: 50 dinner with Sam.",
          });
        try {
          const result = await extractExpenses(input.text, tabs, userId, timeZone, now);
          parsed = result.parsed;
          const usage = result.usage;
          if (parsed.length === 0) record("parse_error", { usage, errorMessage: "No expense in the text" });
          else if (parsed.length > AI_MAX_EXPENSES) {
            record("parse_error", { usage, errorMessage: `${parsed.length} expenses in one text` });
          } else {
            const first = resolve(parsed);
            // Names stay out of the log: only which field was unclear.
            const note = first.kind === "question" ? `Asked for the ${first.question.field}` : undefined;
            record("success", { usage, errorMessage: note });
            return first;
          }
        } catch (err) {
          const errorMessage = err instanceof Error ? err.message : String(err);
          if (isNoObjectError(err)) {
            record("parse_error", { errorMessage });
            throw notUnderstood();
          }
          record("error", { errorMessage });
          throw new ORPCError("INTERNAL_SERVER_ERROR", {
            message: "Something went wrong reading that. Try again, or add it in Manual.",
          });
        }
        if (parsed.length === 0) throw notUnderstood();
        if (parsed.length > AI_MAX_EXPENSES) {
          throw new ORPCError("BAD_REQUEST", {
            message: `That's ${parsed.length} expenses. Add up to ${AI_MAX_EXPENSES} at a time.`,
          });
        }
      }

      return resolve(parsed);
    }),

  /**
   * Saves straight away, with an equal split. Only installed versions from
   * before `draftExpense` call it. Remove once `ai_usage_event` shows no
   * `add_expense` for 30 days.
   */
  addExpense: authed
    .input(z.object({ text: z.string().min(1).max(AI_TEXT_MAX) }))
    .handler(async ({ context, input }) => {
      const userId = context.userId!;
      await requireAiAllowance(userId);

      const [friends, tabs, currentUserRow] = await Promise.all([
        tabData.getDirectTabsForUser(userId),
        tabData.getTabsForUser(userId, {
          includeDirect: false,
          includeMemberIds: true,
        }),
        userData.getById(userId),
      ]);

      type TabContext = {
        tabId: string;
        label: string;
        members: Array<{
          userId: string;
          name: string | null;
          username: string | null;
        }>;
      };

      const tabContexts: TabContext[] = [];

      for (const f of friends ?? []) {
        tabContexts.push({
          tabId: f.id,
          label: `Friend: ${f.friend.name ?? f.friend.username ?? "Unknown"}`,
          members: [
            {
              userId,
              name: currentUserRow?.name ?? null,
              username: currentUserRow?.username ?? null,
            },
            {
              userId: f.friend.id,
              name: f.friend.name,
              username: f.friend.username,
            },
          ],
        });
      }

      for (const t of tabs ?? []) {
        const tabWithMembers = await tabData.getWithMembers(t.id);
        if (tabWithMembers && tabWithMembers.members.length > 0) {
          tabContexts.push({
            tabId: t.id,
            label: `Tab: ${t.name}`,
            members: tabWithMembers.members.map((m) => ({
              userId: m.userId,
              name: m.user.name,
              username: m.user.username,
            })),
          });
        }
      }

      if (tabContexts.length === 0) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Add a friend or create a tab first to add expenses.",
        });
      }

      const contextParts = tabContexts.map(
        (tc) =>
          `${tc.label}\n` +
          `tabId: "${tc.tabId}"\n` +
          `Members (use userId for paidById and participantIds):\n` +
          tc.members
            .map(
              (m) =>
                `  - userId: "${m.userId}", name: ${m.name ?? "null"}, username: ${m.username ? `@${m.username}` : "null"}`,
            )
            .join("\n"),
      );

      const systemPrompt = `You are an expense parsing assistant. Extract expense details from the user's natural language and return structured data. Do NOT guess or make up values when the input is ambiguous.

Current user ID (use for "I paid" or when payer is not specified): ${userId}

Available tabs with members (match tab by label, match people by name or username for paidById/participantIds):

${contextParts.join("\n\n")}

Select the tabId from the lists above. Match "with John" to a friend tab, "in Paris trip" to a group tab. For paidById, use the userId of the person who paid - match by name (e.g. "John paid" -> find John's userId). You MUST pick a tabId from the provided list.

Rules:
- Extract amount in dollars (number). If user says "$50" or "50 dollars", use 50.
- Extract a clear description (e.g. "dinner at the restaurant").
- paidById: Use the userId of the person who paid. When the user explicitly names a payer (e.g. "John paid", "Sarah paid"), use that person's userId. When NO payer is explicitly mentioned, ALWAYS use the current user: ${userId}.
- participantIds: omit for equal split among all members, or provide user IDs to include in split.

CRITICAL - Confidence and ambiguity:
- confidence: 0.0 to 1.0. Use 1.0 only when amount, tab, and participants are clear. When payer is not specified, using current user ${userId} is correct and does NOT reduce confidence.
- Use 0.5 or lower when: multiple tabs could match (e.g. user has two friends named John), amount is unclear, or you had to guess.
- Use 0.3 or lower when: you had to infer or assume critical fields (tab, amount). Defaulting to current user when payer is unspecified is NOT an assumption that reduces confidence.
- ambiguityReason: when confidence < 0.8, briefly explain what is unclear (e.g. "Multiple tabs match 'John'", "Amount not specified"). Never cite "unclear who paid" when the user simply did not mention a payer - in that case use current user.`;

      const userPrompt = `Parse this expense: "${input.text}"`;

      const startedAt = Date.now();
      let usage: { inputTokens?: number; outputTokens?: number } | undefined;
      let confidence: number | undefined;
      const recordUsage = (outcome: AiOutcome, extra?: { expenseId?: string; errorMessage?: string }) => {
        void adminData
          .recordAiUsage({
            userId,
            feature: "add_expense",
            outcome,
            model: AI_MODEL,
            inputChars: input.text.length,
            inputTokens: usage?.inputTokens ?? null,
            outputTokens: usage?.outputTokens ?? null,
            latencyMs: Date.now() - startedAt,
            confidence: confidence != null ? String(confidence) : null,
            expenseId: extra?.expenseId ?? null,
            errorMessage: extra?.errorMessage?.slice(0, 500) ?? null,
          })
          .catch((err) =>
            log("warn", "Failed to record AI usage", { error: String(err) }),
          );
      };

      try {
        const { output, usage: callUsage } = await generateText({
          model: aiModel(),
          system: systemPrompt,
          prompt: userPrompt,
          output: Output.object({
            schema: parsedExpenseSchema,
          }),
        });

        usage = callUsage;
        confidence = output.confidence;

        const CONFIDENCE_THRESHOLD = 0.8;
        if (output.confidence < CONFIDENCE_THRESHOLD) {
          const reason =
            output.ambiguityReason ??
            "Input is ambiguous. Please specify amount, which tab, and who paid.";
          recordUsage("low_confidence", { errorMessage: reason });
          throw new ORPCError("BAD_REQUEST", { message: reason });
        }

        // The model often lists only the payer when nobody else is named. That means everyone.
        const onlyPayer = output.participantIds?.every((id) => id === output.paidById);
        const data = unwrap(
          await expenseService.create(
            {
              tabId: output.tabId,
              paidById: output.paidById,
              amount: output.amount,
              description: tidyDescription(output.description),
              splitType: "equal",
              expenseDate: new Date(),
              participantIds: onlyPayer ? undefined : output.participantIds,
            },
            userId,
          ),
        );

        recordUsage("success", { expenseId: data.expenseId });

        return {
          expenseId: data.expenseId,
          amount: data.amount,
          description: data.description,
          tabName: data.tabName,
          tabId: data.tabId,
          currency: data.currency,
          participants: data.participants,
        };
      } catch (err) {
        if (err instanceof ORPCError) {
          if (confidence == null || confidence >= 0.8) {
            recordUsage("error", { errorMessage: err.message });
          }
          throw err;
        }
        const errMsg = err instanceof Error ? err.message : String(err);
        if (isNoObjectError(err)) {
          recordUsage("parse_error", { errorMessage: errMsg });
          throw new ORPCError("BAD_REQUEST", {
            message:
              "Please include amount and description (e.g. 50 dinner with Sam at Olive Garden).",
          });
        }
        recordUsage("error", { errorMessage: errMsg });
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "Failed to parse expense. Please try again.",
        });
      }
    }),
};
