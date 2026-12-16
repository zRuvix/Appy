import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The project's folder. */
export const root = fileURLToPath(new URL("..", import.meta.url));

/** The settings for running Appy on this computer. */
export function localSettings(address) {
  for (const file of [".env.local", ".env"]) {
    if (existsSync(root + file)) process.loadEnvFile(root + file);
  }
  const { APP_PASSWORD, APPY_DATA = `${root}data` } = process.env;
  if (!APP_PASSWORD) {
    console.error("Set APP_PASSWORD in .env.local first.");
    process.exit(1);
  }
  return { APP_PASSWORD, APPY_DATA, APPY_WEB: `${root}out`, APPY_ADDRESS: address };
}

/** Starts a program next to this one. When either stops, so does the other. */
export function start(command, args, env = {}) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  child.on("error", (error) => {
    console.error(`${command} could not start: ${error.message}`);
    process.exit(1);
  });
  child.on("exit", (code) => process.exit(code ?? 1));
  process.on("exit", () => child.kill());
  return child;
}

/** Runs a program and waits until it is done. */
export function run(command, args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, ...env },
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} failed.`)),
    );
  });
}

export const next = `${root}node_modules/next/dist/bin/next`;
