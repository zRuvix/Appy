import { createWriteStream } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";

const BLOCK = 512;

/** A path of up to 255 characters, split the way the tar format wants it. */
function splitPath(path) {
  if (path.length <= 100) return [path, ""];
  const cut = path.indexOf("/", path.length - 101);
  if (cut === -1 || cut > 155) throw new Error(`Too long for tar: ${path}`);
  return [path.slice(cut + 1), path.slice(0, cut)];
}

function header(path, size, mode, isFolder) {
  const block = Buffer.alloc(BLOCK);
  const octal = (value, length) =>
    `${value.toString(8).padStart(length - 1, "0")}\0`;
  const [name, prefix] = splitPath(path);
  block.write(name, 0);
  block.write(octal(mode, 8), 100);
  block.write(octal(0, 8), 108);
  block.write(octal(0, 8), 116);
  block.write(octal(size, 12), 124);
  block.write(octal(Math.floor(Date.now() / 1000), 12), 136);
  block.write("        ", 148);
  block.write(isFolder ? "5" : "0", 156);
  block.write("ustar\x0000", 257);
  block.write(prefix, 345);
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  return block;
}

async function* entries(folder, name, isProgram) {
  yield header(`${name}/`, 0, 0o755, true);
  const items = await readdir(folder, { withFileTypes: true });
  for (const item of items) {
    const path = `${folder}/${item.name}`;
    const inside = `${name}/${item.name}`;
    if (item.isDirectory()) {
      yield* entries(path, inside, isProgram);
      continue;
    }
    const content = await readFile(path);
    const mode = isProgram(inside) ? 0o755 : 0o644;
    yield header(inside, content.length, mode, false);
    yield content;
    yield Buffer.alloc((BLOCK - (content.length % BLOCK)) % BLOCK);
  }
}

/**
 * Packs a folder into a .tar.gz with Linux permissions. Tools on Windows do
 * not know those, and would let everyone on the server change the files.
 */
export async function pack(folder, name, target, isProgram) {
  async function* archive() {
    yield* entries(folder, name, isProgram);
    yield Buffer.alloc(BLOCK * 2);
  }
  await pipeline(archive(), createGzip(), createWriteStream(target));
}
