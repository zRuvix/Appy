// Runs the Rust server and Next's development server together.
import { localSettings, next, root, run, start } from "./run.mjs";

const manifest = `${root}server/Cargo.toml`;
await run("cargo", ["build", "--manifest-path", manifest]);

const program = process.platform === "win32" ? "appy.exe" : "appy";
start(`${root}server/target/debug/${program}`, [], localSettings("127.0.0.1:8080"));
start(process.execPath, [next, "dev", "-p", "3000"]);
