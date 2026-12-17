import mdx from "@astrojs/mdx";
import preact from "@astrojs/preact";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";

const fontFiles = "./node_modules";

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
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Inter",
      cssVariable: "--font-inter",
      fallbacks: ["system-ui", "sans-serif"],
      options: {
        variants: [
          {
            weight: "100 900",
            style: "normal",
            src: [`${fontFiles}/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2`],
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: "Asap Condensed",
      cssVariable: "--font-asap-condensed",
      fallbacks: ["system-ui", "sans-serif"],
      options: {
        variants: [
          {
            weight: "800",
            style: "normal",
            src: [`${fontFiles}/@fontsource/asap-condensed/files/asap-condensed-latin-800-normal.woff2`],
          },
        ],
      },
    },
  ],
});
