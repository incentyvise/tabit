// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { announcedChanges } from "shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { nav, markSeen, recover } = vi.hoisted(() => ({
  nav: { search: "" },
  markSeen: vi.fn(),
  recover: vi.fn(),
}));
vi.mock("@/lib/navigation", () => ({
  useSearchParams: () => [new URLSearchParams(nav.search)],
}));
vi.mock("@/lib/whats-new", () => ({ useWhatsNew: () => ({ markSeen }) }));
vi.mock("@/src/lib/sw-update", () => ({ recoverFromStaleBuild: recover }));
vi.mock("@/components/whats-new", () => ({
  ChangelogEntry: ({ day }: { day: { date: string } }) => <p>{day.date}</p>,
}));
vi.mock("@/components/screen", () => ({
  BackButton: () => null,
  ScreenHeader: () => null,
  Screen: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { WhatsNewPage } from "./page";

const latest = announcedChanges()[0]!;

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

test("shows the changes when this build has the one from the notification", () => {
  nav.search = `change=${latest.id}`;
  render(<WhatsNewPage />);
  expect(screen.getByText(latest.date)).toBeTruthy();
  expect(markSeen).toHaveBeenCalled();
  expect(recover).not.toHaveBeenCalled();
});

test("gets the newest build first when it doesn't", () => {
  nav.search = "change=from-the-future";
  recover.mockResolvedValue(true);
  render(<WhatsNewPage />);
  expect(screen.getByText("Getting the latest version")).toBeTruthy();
  expect(recover).toHaveBeenCalledWith({ onlyIfNewer: true });
  expect(markSeen).not.toHaveBeenCalled();
});

test("shows what it has when there is no newer build", async () => {
  nav.search = "change=from-the-future";
  recover.mockResolvedValue(false);
  render(<WhatsNewPage />);
  expect(await screen.findByText(latest.date)).toBeTruthy();
});
