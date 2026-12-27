import { ANNOUNCEMENT_NAME_MAX, ANNOUNCEMENT_TEXT_MAX, announcementWordsSchema } from "models";
import { announcementService } from "services";
import { announcementTitle, getAppUrl } from "shared";
import { z } from "zod";
import { ToolError, unwrap } from "../context.js";
import { defineTool } from "../tool.js";

const pageUrl = () => new URL("/admin/announcements", getAppUrl()).href;

/**
 * For whoever runs this server. They only prepare: sending a test, publishing
 * and notifying happen on the admin page, by a person.
 */
export const adminTools = [
  defineTool({
    name: "list_announcements",
    title: "List announcements",
    description:
      "Lists the latest changes in Tab's changelog with their announcement: none yet, a draft, or published. `reach` is how many people a notification would go to.",
    scope: "read",
    adminOnly: true,
    input: z.object({}),
    async handler() {
      const overview = await announcementService.overview();
      return { summary: `Drafts are published at ${pageUrl()}`, data: overview };
    },
  }),

  defineTool({
    name: "draft_announcement",
    title: "Draft an announcement",
    description:
      "Writes or replaces the draft announcement for a change in the changelog. Nobody sees it: the user tests and publishes it on the admin page. Can be repeated until it's published.",
    scope: "write",
    adminOnly: true,
    input: z.object({
      changeId: z.string().min(1).describe("From list_announcements."),
      name: z
        .string()
        .min(1)
        .max(ANNOUNCEMENT_NAME_MAX)
        .describe(
          'The feature in a few words, lowercase unless it is a name. Follows "New: " on the card and "New in Tab: " in the notification, e.g. "profile pictures".',
        ),
      text: z
        .string()
        .min(1)
        .max(ANNOUNCEMENT_TEXT_MAX)
        .describe("The notification's one sentence: what people can do now, in plain words."),
    }),
    annotations: { idempotentHint: true, destructiveHint: false },
    async handler(args) {
      const words = announcementWordsSchema.safeParse(args);
      if (!words.success) throw new ToolError("The name and the text can't be empty.");
      unwrap(await announcementService.saveDraft(words.data));
      return {
        summary: `Draft saved. Nobody has been told yet: the user can test and publish it at ${pageUrl()}`,
        data: { title: announcementTitle(words.data.name), text: words.data.text },
      };
    },
  }),
];
