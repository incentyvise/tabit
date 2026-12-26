#!/usr/bin/env node
// Runs a command with Tab's settings: the root .env if there is one, else Doppler
// if it's installed, else only what the shell already has.
//   node scripts/with-env.mjs <command> [args...]
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const command = process.argv.slice(2);
if (command.length === 0) {
  console.error("Usage: node scripts/with-env.mjs <command> [args...]");
  process.exit(1);
}

const envFile = fileURLToPath(new URL("../.env", import.meta.url));
let run = command;
if (existsSync(envFile)) {
  // Values already in the shell win.
  process.loadEnvFile(envFile);
  process.env.VITE_PWA_URL ||= process.env.PWA_URL || process.env.PUBLIC_URL || "";
} else if (spawnSync("doppler", ["--version"], { stdio: "ignore" }).status === 0) {
  run = ["doppler", "run", "--", ...command];
} else {
  console.error("No .env file, so using only the shell's variables. To add one: cp .env.example .env");
}

const child = spawn(run[0], run.slice(1), { stdio: "inherit" });
child.on("error", (err) => {
  console.error(`Couldn't run ${run[0]}: ${err.message}`);
  process.exit(1);
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
