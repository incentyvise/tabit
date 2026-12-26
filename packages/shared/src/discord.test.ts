import { afterEach, expect, it, vi } from "vitest";
import { sendDiscordWebhook } from "./discord.js";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  ["https://tab.example.com", "https://tab.example.com/icon-192x192.png"],
  ["http://localhost:3003", undefined],
])("with the app at %s, the avatar is %s", (url, avatar) => {
  const fetch = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("DISCORD_WEBHOOK_URL", "https://discord.example.com/hook");
  vi.stubEnv("PWA_URL", "");
  vi.stubEnv("PUBLIC_URL", url);
  sendDiscordWebhook("Hi");
  expect(JSON.parse(fetch.mock.calls[0]![1].body).avatar_url).toBe(avatar);
});
