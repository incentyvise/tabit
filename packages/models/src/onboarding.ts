import { z } from "zod";

/** "What are you splitting first?" */
export const onboardingIntentSchema = z.enum([
  "trip",
  "home",
  "friend",
  "splitwise",
  "exploring",
]);
export type OnboardingIntent = z.infer<typeof onboardingIntentSchema>;

/**
 * Stored as JSON in `user_preference` under the key `onboarding`. Only users who
 * signed up through the v2 flow have it, so existing users never see the
 * getting-started checklist. Checklist progress itself is derived from live data.
 */
export const onboardingStateSchema = z.object({
  v: z.literal(1),
  intent: onboardingIntentSchema.optional(),
  /** Set when the checklist was dismissed or completed. */
  dismissedAt: z.string().optional(),
});
export type OnboardingState = z.infer<typeof onboardingStateSchema>;

/** Null for a missing, malformed or unknown-version value. */
export function parseOnboardingState(
  value: string | null | undefined,
): OnboardingState | null {
  if (!value) return null;
  try {
    const parsed = onboardingStateSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
