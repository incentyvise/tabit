import { getAppUrl } from "./env.js";

export function sendDiscordWebhook(content: string): void {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) return;

  const appUrl = getAppUrl();
  const body = {
    content,
    username: "Tab",
    // Discord fetches the picture itself, so it needs a public address.
    ...(appUrl.startsWith("https://") && { avatar_url: `${appUrl}/icon-192x192.png` }),
  };

  fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch((err) => console.error("Discord webhook failed:", err));
}
