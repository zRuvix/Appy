// Runs the finished app on this computer. Run `npm run build` first.
import { localSettings, root, start } from "./run.mjs";

const program = process.platform === "win32" ? "appy.exe" : "appy";
start(
  `${root}server/target/release/${program}`,
  [],
  localSettings(process.env.APPY_ADDRESS ?? "127.0.0.1:3000"),
);
