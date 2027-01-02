/**
 * What changed in Tab, for the people who use it. The app (What's new) and the
 * website (tabit.in/changelog) both show this list, newest day first.
 *
 * Add to it in the same pull request as the change:
 * - Write what people can do now, in plain words. Leave out work they won't notice.
 * - Something new goes in `changes`, something repaired in `fixes`.
 * - Nothing here interrupts anyone. An admin announces a big change separately
 *   (admin → Announcements), which adds the card, the dot and a notification.
 * - `id`s are saved with accounts, so never change or reuse one.
 */
export type Change = {
  id: string;
  title: string;
  text: string;
  /** Opens the feature in the app. `to` is a page of the app. */
  action?: { label: string; to: string };
};

export type ChangelogDay = {
  /** When it reached people, as YYYY-MM-DD. */
  date: string;
  changes: Change[];
  fixes?: string[];
};

export const CHANGELOG: ChangelogDay[] = [
  {
    date: "2027-01-02",
    changes: [
      {
        id: "feature-notifications",
        title: "Hear about big new features",
        text: "Tab can notify you when something big is new. You can turn it off under You → Notifications.",
      },
    ],
  },
  {
    date: "2027-01-01",
    changes: [
      {
        id: "change-email",
        title: "Change your email",
        text: "Move your account to a new email address. Your tabs and balances stay as they are.",
        action: { label: "Change email", to: "/me/email" },
      },
    ],
  },
  {
    date: "2026-12-31",
    changes: [
      {
        id: "private-emails",
        title: "Your email stays private",
        text: "People in your tabs no longer get your email address.",
      },
    ],
    fixes: ["New profile pictures show up right away"],
  },
  {
    date: "2026-12-28",
    changes: [
      {
        id: "faster-updates",
        title: "Faster updates",
        text: "New versions of Tab download in seconds instead of minutes.",
      },
    ],
  },
  {
    date: "2026-12-27",
    changes: [
      {
        id: "profile-pictures",
        title: "Set a profile picture",
        text: "Swap your drawn face for a photo. It shows up everywhere in Tab, so friends spot you faster.",
        action: { label: "Add a picture", to: "/me/profile" },
      },
    ],
    fixes: [
      "The reaction picker is no longer cut off at the bottom",
      "Updates no longer get stuck while downloading",
    ],
  },
  {
    date: "2026-12-26",
    changes: [
      {
        id: "balances-side-by-side",
        title: "Balances side by side",
        text: "What you’re owed and what you owe share one row, so more of your tabs fit on screen.",
      },
    ],
  },
  {
    date: "2026-12-25",
    changes: [
      {
        id: "new-look",
        title: "A new look for Tab",
        text: "Each tab now reads like a conversation, and adding an expense and settling up are redesigned.",
      },
      {
        id: "spending-page",
        title: "Clearer spending",
        text: "The spending page shows what each person paid next to their share.",
      },
      {
        id: "archive-tabs",
        title: "Archive settled tabs",
        text: "Put a finished trip away. A new expense brings it back.",
      },
    ],
  },
];

export type DatedChange = Change & { date: string };

/** Every change, newest day first. */
export function allChanges(days: ChangelogDay[] = CHANGELOG): DatedChange[] {
  return days.flatMap(({ date, changes }) => changes.map((c) => ({ ...c, date })));
}

/**
 * Whether an announced change is still news to someone. Not when it's the last
 * one they saw (`seenId`), and not when they joined the day it came or later:
 * to them it was always there.
 */
export function isNewsTo(
  change: DatedChange,
  { seenId, joinedAt }: { seenId: string | null; joinedAt: Date | string },
): boolean {
  return seenId !== change.id && new Date(joinedAt).toISOString().slice(0, 10) < change.date;
}

/** `name` is the feature in a few words: "profile pictures". */
export const announcementTitle = (name: string) => `New in Tab: ${name}`;
