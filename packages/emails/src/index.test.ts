import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderCodeEmail } from "./index.js";
import { brand, dark, light, radius } from "./theme.js";

const props = {
  appName: "Tab",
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
    const lightOnes = html.match(/<[^>]+background-color:(#f3f4f8|#ffffff)[^>]*>/g) ?? [];
    expect(lightOnes).toHaveLength(2);
    for (const tag of lightOnes) expect(tag).toMatch(/class="(page|card)"/);
  });

  it("says what a verification code is for", async () => {
    const email = await renderCodeEmail({ ...props, purpose: "email-verification" });
    expect(email.subject).toBe("Verify your email for Tab: 123456");
    expect(email.html).toContain("Verify your email");
    expect(email.html).not.toContain("sign-in");
  });

  it("escapes the app name and loads nothing from elsewhere", async () => {
    const { html } = await renderCodeEmail({ ...props, appName: "A <b>& B" });
    expect(html).toContain("A &lt;b&gt;&amp; B");
    expect(html).not.toMatch(/<img|<link|url\(/);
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
    expect(css("email.css")).toContain(`--email-light-${name}: ${value};`);
  }
  for (const [name, value] of Object.entries(radius)) {
    expect(css("email.css")).toContain(`--email-radius-${name}: ${value}px;`);
  }
});
