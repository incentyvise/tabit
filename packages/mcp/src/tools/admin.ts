import { z } from "zod";
import { announcementService } from "services";
import { ToolError, unwrap } from "../context.js";
import { defineTool } from "../tool.js";

const changeId = z.string().min(1).describe("From list_announcements.");

/** For whoever runs this server. The admin page uses the same service. */
export const adminTools = [
  defineTool({
    name: "list_announcements",
    title: "List announcements",
    description:
      "Lists the big new features that can be announced to everyone who uses Tab, newest first: the exact notification, how many people it went or would go to, and why it can't be sent if it can't. The wording comes from the changelog in Tab's code and can't be changed here.",
    scope: "read",
    adminOnly: true,
    input: z.object({}),
    async handler() {
      const announcements = await announcementService.list();
      const ready = announcements.find((a) => !a.blocked);
      return {
        summary: ready
          ? `"${ready.title}" can be sent to ${ready.recipients} people.`
          : "Nothing can be sent now.",
        data: { announcements },
      };
    },
  }),

  defineTool({
    name: "send_test_announcement",
    title: "Send yourself a test announcement",
    description:
      "Sends the notification only to the user's own devices, exactly as everyone would get it. Can be repeated.",
    scope: "write",
    adminOnly: true,
    input: z.object({ changeId }),
    annotations: { destructiveHint: false },
    async handler(args, ctx) {
      unwrap(await announcementService.sendTest(ctx.userId, args.changeId));
      return { summary: "Test sent to your own devices." };
    },
  }),

  defineTool({
    name: "send_announcement",
    title: "Announce a feature to everyone",
    description:
      "Notifies everyone who hasn't seen the feature yet, between 10:00 and 20:00 in their own time zone. It can't be undone, and works once per feature and once every 28 days. Without `confirm` it sends nothing and returns a preview. Show the user the title, the text and the number of people, and pass confirm: true only after they say yes to exactly that.",
    scope: "write",
    adminOnly: true,
    input: z.object({
      changeId,
      confirm: z
        .boolean()
        .default(false)
        .describe("true only after the user approved the preview."),
    }),
    annotations: { destructiveHint: true, openWorldHint: true },
    async handler(args, ctx) {
      if (args.confirm) {
        const { recipients } = unwrap(await announcementService.send(ctx.userId, args.changeId));
        return {
          summary: `On its way to ${recipients} people, each in their own daytime.`,
          data: { changeId: args.changeId, recipients },
        };
      }
      const item = (await announcementService.list()).find((a) => a.changeId === args.changeId);
      if (!item) throw new ToolError("There is no announced change with that id. See list_announcements.");
      if (item.blocked) throw new ToolError(`It can't be sent: ${item.blocked}.`);
      return {
        summary: "Nothing sent yet. Ask the user to approve this, then call again with confirm: true.",
        data: { changeId: item.changeId, title: item.title, body: item.body, recipients: item.recipients },
      };
    },
  }),
];
