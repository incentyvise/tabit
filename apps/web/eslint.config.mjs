import js from "@eslint/js";
import astro from "eslint-plugin-astro";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: ["dist/**", ".astro/**", ".wrangler/**", "node_modules/**"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  astro.configs.recommended,
);
