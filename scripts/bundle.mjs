// Makes dist/appy.tar.gz: everything a Linux server needs to run Appy.
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { buildPages } from "./pages.mjs";
import { root, run } from "./run.mjs";
import { pack } from "./tar.mjs";

const TARGETS = {
  amd64: "x86_64-unknown-linux-musl",
  arm64: "aarch64-unknown-linux-musl",
};
const bundle = `${root}dist/appy`;

await buildPages();
await run("rustup", ["target", "add", ...Object.values(TARGETS)]);

await rm(`${root}dist`, { recursive: true, force: true });
await mkdir(`${bundle}/app/bin`, { recursive: true });
for (const [name, target] of Object.entries(TARGETS)) {
  await run("cargo", [
    "build",
    "--release",
    "--locked",
    "--target",
    target,
    "--config",
    `target.${target}.linker="rust-lld"`,
    "--manifest-path",
    `${root}server/Cargo.toml`,
  ]);
  await cp(
    `${root}server/target/${target}/release/appy`,
    `${bundle}/app/bin/appy-${name}`,
  );
}

await cp(`${root}out`, `${bundle}/app/web`, { recursive: true });
// The bundler copies these in as well, but the app loads its own copy from
// `nudity-model`.
const media = `${bundle}/app/web/_next/static/media`;
for (const file of await readdir(media)) {
  if (/^ort-wasm.*\.wasm$/.test(file)) await rm(`${media}/${file}`);
}

await cp(`${root}deploy/Dockerfile`, `${bundle}/app/Dockerfile`);
for (const file of [
  "Caddyfile",
  "nginx",
  "env.example",
  "appy.service",
  "HOSTING.md",
]) {
  await cp(`${root}deploy/${file}`, `${bundle}/${file}`, { recursive: true });
}
// The same compose.yml as in the project, but it builds from the programs in
// `app` and finds the web server settings next to it.
const compose = await readFile(`${root}compose.yml`, "utf8");
await writeFile(
  `${bundle}/compose.yml`,
  compose
    .replace("build: .", "build: ./app")
    .replaceAll("./deploy/", "./")
    .replace(/^# Builds and runs Appy from this folder\..*$/m, "# Runs Appy. See HOSTING.md."),
);

await pack(bundle, "appy", `${root}dist/appy.tar.gz`, (path) =>
  path.startsWith("appy/app/bin/"),
);
console.log("\nReady: dist/appy.tar.gz\nNext steps: deploy/HOSTING.md");
