import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import satori from "satori";
import sharp from "sharp";
import { faceUrl } from "design/face";
import { wordmark } from "design/wordmark";
import { examplePeople, faceSeeds } from "./people";

// Satori turns the text into shapes, so the result doesn't depend on which fonts
// the build machine has. It reads .woff, not the .woff2 files the site uses.
const { resolve } = createRequire(import.meta.url);
const fonts = Promise.all(
  [
    { name: "Gabarito", weight: 600 as const, file: "@fontsource/gabarito/files/gabarito-latin-600-normal.woff" },
    { name: "Figtree", weight: 500 as const, file: "@fontsource/figtree/files/figtree-latin-500-normal.woff" },
  ].map(async ({ file, ...font }) => ({ ...font, data: await readFile(resolve(file)) })),
);

const box = (style: object, children: unknown) => ({ type: "div", props: { style: { display: "flex", ...style }, children } });

interface Card {
  title: string;
  /** Small line at the bottom, such as the section's name. */
  label: string;
}

/** Satori can't encode the non-Latin quotes in a face's SVG, so it gets base64. */
function faceBase64(seed: string): string {
  const svg = decodeURIComponent(faceUrl(seed).replace("data:image/svg+xml,", ""));
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** A 1200 x 630 share image. The colours match packages/design/src/tokens.css. */
export async function drawCard({ title, label }: Card): Promise<Buffer> {
  const size = title.length > 44 ? 76 : title.length > 34 ? 88 : 104;
  const path = (d: string, fill: string) => ({ type: "path", props: { d, fill } });
  const logo = {
    type: "svg",
    props: {
      viewBox: wordmark.viewBox,
      width: 121,
      height: 66,
      children: [path(wordmark.letters, "#ffffff"), path(wordmark.dot, "#ffffff")],
    },
  };
  const faces = box(
    {},
    examplePeople.map((person, index) => ({
      type: "img",
      props: {
        src: faceBase64(faceSeeds[person]),
        width: 84,
        height: 84,
        style: { borderRadius: 42, border: "5px solid #5e6ad2", marginLeft: index === 0 ? 0 : -20 },
      },
    })),
  );
  // A coloured panel on black, like the ones in the app.
  const card = box({ boxSizing: "border-box", width: "100%", height: "100%", padding: 20, background: "#08090a" }, [
    box(
      {
        flex: 1,
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "44px 52px",
        borderRadius: 56,
        background: "#5e6ad2",
        color: "#ffffff",
      },
      [
        box({ justifyContent: "space-between", alignItems: "center" }, [logo, faces]),
        box({ fontFamily: "Gabarito", fontSize: size, lineHeight: 1.08, letterSpacing: "-0.015em", textWrap: "balance" }, title),
        box({ justifyContent: "space-between", fontFamily: "Figtree", fontSize: 32 }, [box({}, label), box({}, "tabit.in")]),
      ],
    ),
  ]);
  const svg = await satori(card as Parameters<typeof satori>[0], { width: 1200, height: 630, fonts: await fonts });
  return sharp(Buffer.from(svg)).png({ palette: true, quality: 90 }).toBuffer();
}
