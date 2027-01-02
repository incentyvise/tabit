import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderCodeEmail } from "./index.js";
import { brand, dark, light } from "./theme.js";

const props = {
  logoUrl: "https://tab.example.com/icon-192x192.png",
  code: "123456",
  purpose: "sign-in",
  expiresInMinutes: 5,
} as const;

describe("renderCodeEmail", () => {
  it("shows the code as one unbroken number in the HTML and the text", async () => {
    const email = await renderCodeEmail(props);
    expect(email.subject).toBe("Sign in to Tab: 123456");
    expect(email.html).toMatch(/>123456</);
    expect(email.html).toContain("prefers-color-scheme: dark");
    expect(email.text).toBe(
      "Enter this code to sign in to Tab.\n\n123456\n\nThis code expires in 5 minutes.\n\n" +
        "Didn't ask for this? You can ignore this email. Don't share the code with anyone.",
    );
  });

  it("has one title, which names the email", async () => {
    const { html } = await renderCodeEmail(props);
    expect(html.match(/<title>.*?<\/title>/g)).toEqual(["<title>Sign in to Tab</title>"]);
  });

  it("lets the dark styles replace every light background", async () => {
    const { html } = await renderCodeEmail(props);
    const lightOnes = html.match(/<[^>]+background-color:(#f4f5f8|#ffffff)[^>]*>/g) ?? [];
    expect(lightOnes).toHaveLength(2);
    for (const tag of lightOnes) expect(tag).toMatch(/class="(page|card)"/);
  });

  it.each([
    ["confirm-email-change", "Change your email for Tab: 123456"],
    ["verify-new-email", "Verify your new email for Tab: 123456"],
  ] as const)("says what a %s code is for", async (purpose, subject) => {
    const email = await renderCodeEmail({ ...props, purpose });
    expect(email.subject).toBe(subject);
    expect(email.html).not.toContain("sign-in");
  });

  it("loads nothing but the logo", async () => {
    const { html } = await renderCodeEmail(props);
    expect(html.match(/<img[^>]*>/g)).toEqual([
      expect.stringMatching(/alt="Tab".*src="https:\/\/tab\.example\.com\/icon-192x192\.png"/),
    ]);
    expect(html).not.toMatch(/<link|url\(/);
  });
});

it("matches packages/design", () => {
  // Read by path: depending on `design` would put its fonts and faces in the API image.
  const css = (file: string) =>
    readFileSync(new URL(`../../design/src/${file}`, import.meta.url), "utf8");
  for (const [name, value] of Object.entries({ ...dark, ...brand })) {
    expect(css("tokens.css")).toContain(`--${name}: ${value};`);
  }
  for (const [name, value] of Object.entries(light)) {
    expect(css("light.css")).toContain(`--${name}: ${value};`);
  }
});
