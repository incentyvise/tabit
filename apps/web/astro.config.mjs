import mdx from "@astrojs/mdx";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";

const fontFiles = "./node_modules/@fontsource-variable";

export default defineConfig({
  site: "https://tabit.in",
  output: "static",
  // Emit blog.html, not blog/index.html, so URLs have no trailing slash.
  // wrangler.jsonc redirects /blog/ to /blog to match.
  trailingSlash: "never",
  build: { format: "file" },
  // Keep the space when a line breaks between text and an inline tag.
  compressHTML: true,
  integrations: [mdx()],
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
            src: [`${fontFiles}/inter/files/inter-latin-wght-normal.woff2`],
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: "Bricolage Grotesque",
      cssVariable: "--font-bricolage",
      fallbacks: ["system-ui", "sans-serif"],
      options: {
        variants: [
          {
            weight: "200 800",
            stretch: "75% 100%",
            style: "normal",
            src: [
              `${fontFiles}/bricolage-grotesque/files/bricolage-grotesque-latin-wdth-normal.woff2`,
            ],
          },
        ],
      },
    },
  ],
});
