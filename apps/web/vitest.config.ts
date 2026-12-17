import { fileURLToPath } from "node:url";
import { defineProject, mergeConfig } from "vitest/config";
import shared from "../../vitest.shared.js";

export default mergeConfig(
  shared,
  defineProject({
    resolve: {
      alias: {
        "@shared": fileURLToPath(new URL("../../packages/shared/src", import.meta.url)),
      },
    },
    test: { name: "web" },
  }),
);
