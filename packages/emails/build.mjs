// React Email brings a CLI, Tailwind and a dev server with it. Bundling the
// templates keeps all of that, and React, out of the server's node_modules.
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.tsx"],
  outfile: "dist/index.js",
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node26",
  define: { "process.env.NODE_ENV": '"production"' },
  minifySyntax: true,
  // Bundled CommonJS code (react-dom) still calls require() for Node's own modules.
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
  },
  logLevel: "warning",
});
