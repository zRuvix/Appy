import { createStore } from "./store";

/** Display choices that stay on this device. */

function read(key: string) {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked. The choice still applies to this visit.
  }
}

export type TileSize = "small" | "medium" | "large";
export const TILE_SIZES: TileSize[] = ["small", "medium", "large"];

export const tileSize = createStore<TileSize>("medium");
const savedSize = TILE_SIZES.find((size) => size === read("tile-size"));
if (savedSize) tileSize.set(savedSize);

export function setTileSize(size: TileSize) {
  tileSize.set(size);
  write("tile-size", size);
}

// The width itself comes from CSS, through `data-sidebar` on <html>. A script
// in the root layout sets that before the first paint.
export const sidebarCollapsed = createStore(false);
if (read("sidebar") === "collapsed") sidebarCollapsed.set(true);

export function toggleSidebar() {
  const collapsed = !sidebarCollapsed.get();
  const value = collapsed ? "collapsed" : "open";
  document.documentElement.dataset.sidebar = value;
  sidebarCollapsed.set(collapsed);
  write("sidebar", value);
}

export const ACCENTS = [
  { value: "film", label: "Yellow", color: "#ffc21a" },
  { value: "coral", label: "Coral", color: "#ff9276" },
  { value: "leaf", label: "Green", color: "#86d67c" },
  { value: "sky", label: "Blue", color: "#74c5ff" },
  { value: "lilac", label: "Lilac", color: "#c9adff" },
] as const;
export type Accent = (typeof ACCENTS)[number]["value"];

// Like the sidebar, the colour comes from CSS and is set before first paint.
export const accent = createStore<Accent>("film");
const savedAccent = ACCENTS.find(({ value }) => value === read("accent"));
if (savedAccent) accent.set(savedAccent.value);

export function setAccent(value: Accent) {
  document.documentElement.dataset.accent = value;
  accent.set(value);
  write("accent", value);
}

export const calmMotion = createStore(false);
if (read("motion") === "less") calmMotion.set(true);

export function setCalmMotion(calm: boolean) {
  document.documentElement.dataset.motion = calm ? "less" : "full";
  calmMotion.set(calm);
  write("motion", calm ? "less" : "full");
}

/** Whether to skip movement, by choice here or in the system's settings. */
export const prefersCalm = () =>
  document.documentElement.dataset.motion === "less" ||
  matchMedia("(prefers-reduced-motion: reduce)").matches;

export const UPLOADS_AT_ONCE = [1, 3, 6];
export const uploadsAtOnce = createStore(3);
const savedUploads = Number(read("uploads-at-once"));
if (UPLOADS_AT_ONCE.includes(savedUploads)) uploadsAtOnce.set(savedUploads);

export function setUploadsAtOnce(count: number) {
  uploadsAtOnce.set(count);
  write("uploads-at-once", String(count));
}

/** Minutes without use before this device locks itself. Zero means never. */
export const AUTO_LOCK = [0, 5, 15, 60];
export const autoLock = createStore(0);
const savedAutoLock = Number(read("auto-lock"));
if (AUTO_LOCK.includes(savedAutoLock)) autoLock.set(savedAutoLock);

export function setAutoLock(minutes: number) {
  autoLock.set(minutes);
  write("auto-lock", String(minutes));
}

/** True once per device for each name, for hints that are only shown once. */
export function isFirstTime(name: string) {
  if (read(name)) return false;
  write(name, "shown");
  return read(name) !== null;
}

/** Whether Hidden is in the menu. Off, it is still in Settings. */
export const hiddenInMenu = createStore(true);
if (read("hidden-in-menu") === "no") hiddenInMenu.set(false);

export function setHiddenInMenu(shown: boolean) {
  hiddenInMenu.set(shown);
  write("hidden-in-menu", shown ? "yes" : "no");
}
