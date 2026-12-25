import mdx from "@astrojs/mdx";
import preact from "@astrojs/preact";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";

const fontFiles = "../../packages/design/node_modules/@fontsource-variable";

export default defineConfig({
  site: "https://tabit.in",
  output: "static",
  // Emit blog.html, not blog/index.html, so URLs have no trailing slash.
  // wrangler.jsonc redirects /blog/ to /blog to match.
  trailingSlash: "never",
  build: { format: "file" },
  // Keep the space when a line breaks between text and an inline tag.
  compressHTML: true,
  integrations: [mdx(), preact()],
  vite: { plugins: [tailwindcss()] },
  // The app's fonts, from packages/design.
  fonts: ["Figtree", "Gabarito"].map((name) => ({
    provider: fontProviders.local(),
    name,
    cssVariable: `--font-${name.toLowerCase()}`,
    fallbacks: ["system-ui", "sans-serif"],
    options: {
      variants: [
        {
          weight: name === "Figtree" ? "300 900" : "400 900",
          style: "normal",
          src: [`${fontFiles}/${name.toLowerCase()}/files/${name.toLowerCase()}-latin-wght-normal.woff2`],
        },
      ],
    },
  })),
});
