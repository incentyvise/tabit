import { z } from "zod";

/** One line that fits on a lock screen. */
const line = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1).max(max));

export const ANNOUNCEMENT_NAME_MAX = 40;
export const ANNOUNCEMENT_TEXT_MAX = 110;

/** The words of an announcement. */
export const announcementWordsSchema = z.object({
  /** Id of the change in the changelog. */
  changeId: z.string().min(1).max(60),
  /** The feature in a few words, after "New: " and "New in Tab: ". */
  name: line(ANNOUNCEMENT_NAME_MAX),
  /** What the notification says below it. */
  text: line(ANNOUNCEMENT_TEXT_MAX),
});
export type AnnouncementWords = z.infer<typeof announcementWordsSchema>;
