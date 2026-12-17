import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import satori from "satori";
import sharp from "sharp";
import { wordmark } from "./wordmark";

// Satori turns the text into shapes, so the result doesn't depend on which fonts
// the build machine has. It reads .woff, not the .woff2 files the site uses.
const { resolve } = createRequire(import.meta.url);
const fonts = Promise.all(
  [
    { name: "Asap Condensed", weight: 800 as const, file: "@fontsource/asap-condensed/files/asap-condensed-latin-800-normal.woff" },
    { name: "Inter", weight: 500 as const, file: "@fontsource/inter/files/inter-latin-500-normal.woff" },
  ].map(async ({ file, ...font }) => ({ ...font, data: await readFile(resolve(file)) })),
);

const box = (style: object, children: unknown) => ({ type: "div", props: { style: { display: "flex", ...style }, children } });

interface Card {
  title: string;
  /** Small line at the bottom, such as the section's name. */
  label: string;
}

/** A 1200 x 630 share image. The colours match src/styles/global.css. */
export async function drawCard({ title, label }: Card): Promise<Buffer> {
  const size = title.length > 44 ? 92 : title.length > 34 ? 104 : 128;
  const path = (d: string, fill: string) => ({ type: "path", props: { d, fill } });
  const logo = {
    type: "svg",
    props: {
      viewBox: wordmark.viewBox,
      width: 121,
      height: 66,
      children: [path(wordmark.letters, "#ffffff"), path(wordmark.dot, "#5070ff")],
    },
  };
  const card = box(
    {
      boxSizing: "border-box",
      width: "100%",
      height: "100%",
      flexDirection: "column",
      justifyContent: "space-between",
      padding: "60px 64px 56px",
      background: "#08090a",
      borderBottom: "16px solid #5e6ad2",
      color: "#ffffff",
    },
    [
      logo,
      box({ fontFamily: "Asap Condensed", fontSize: size, lineHeight: 1, letterSpacing: "-0.01em", textWrap: "balance" }, title),
      box({ justifyContent: "space-between", fontFamily: "Inter", fontSize: 30, color: "#c3c7d1" }, [
        box({}, label),
        box({}, "tabit.in"),
      ]),
    ],
  );
  const svg = await satori(card as Parameters<typeof satori>[0], { width: 1200, height: 630, fonts: await fonts });
  return sharp(Buffer.from(svg)).png({ palette: true, quality: 90 }).toBuffer();
}
