// Runs on import: before migrations (entrypoint.sh) and first thing in the API.
import { findEnvProblems } from "./lib/env-problems.js";

const { errors, warnings } = findEnvProblems(process.env);
// entrypoint.sh already printed the warnings.
if (!process.env.TAB_ENV_CHECKED) for (const warning of warnings) console.warn(`[config] ${warning}`);
if (errors.length > 0) {
  for (const error of errors) console.error(`[config] ${error}`);
  console.error("[config] Tab can't start until this is fixed. See README.md, Self-hosting.");
  process.exit(1);
}
