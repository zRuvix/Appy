import { createStore } from "./store";

/**
 * Looks for a newer release of Appy on GitHub, at most once a day per device.
 * Only the browser asks, and GitHub learns nothing but that someone checked.
 * A fork that publishes its own releases changes REPOSITORY.
 */

export const REPOSITORY = "zRuvix/Appy";
export const UPDATE_COMMAND = "docker compose pull && docker compose up -d";
const RELEASES = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const DAY = 24 * 60 * 60 * 1000;
const APP_VERSION = process.env.APP_VERSION!;

export type Release = { version: string; url: string; published: string };

type Saved = { checked: number; release: Release | null };

function read<T>(key: string): T | null {
  try {
    const text = localStorage.getItem(key);
    return text === null ? null : (JSON.parse(text) as T);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be blocked. Then it checks again on the next visit.
  }
}

/** Whether version `a` is newer than `b`, both like 1.2.3. */
export function isNewer(a: string, b: string) {
  const parts = (version: string) =>
    version.replace(/^v/, "").split(/[.-]/).map((part) => Number(part) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

/** Whether this device looks for updates. On unless turned off here. */
export const updateChecks = createStore(true);
if (typeof window !== "undefined" && read("update-checks") === false) {
  updateChecks.set(false);
}

/** The newer release, once one is found. */
export const newRelease = createStore<Release | null>(null);

function remember(release: Release | null) {
  newRelease.set(
    release && isNewer(release.version, APP_VERSION) ? release : null,
  );
}

export function setUpdateChecks(on: boolean) {
  updateChecks.set(on);
  write("update-checks", on);
  if (on) void checkForUpdate(true);
  else newRelease.set(null);
}

/** Asks GitHub, unless it was asked in the last day. `now` asks anyway. */
export async function checkForUpdate(now = false): Promise<Release | null> {
  if (!updateChecks.get()) return null;
  const saved = read<Saved>("update-check");
  if (!now && saved && Date.now() - saved.checked < DAY) {
    remember(saved.release);
    return newRelease.get();
  }
  const response = await fetch(RELEASES, {
    headers: { Accept: "application/vnd.github+json" },
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  // No release yet is not a failure.
  if (response.status === 404) {
    write("update-check", { checked: Date.now(), release: null });
    remember(null);
    return null;
  }
  if (!response.ok) throw new Error("GitHub did not answer.");
  const latest = (await response.json()) as {
    tag_name: string;
    html_url: string;
    published_at: string;
  };
  const release = {
    version: latest.tag_name.replace(/^v/, ""),
    url: latest.html_url,
    published: latest.published_at,
  };
  write("update-check", { checked: Date.now(), release });
  remember(release);
  return newRelease.get();
}

/** Calls `tell` once for each new version this device has not been told of. */
export async function watchForUpdates(tell: (release: Release) => void) {
  try {
    const release = await checkForUpdate();
    if (!release || read<string>("update-told") === release.version) return;
    write("update-told", release.version);
    tell(release);
  } catch {
    // Offline, or GitHub is busy. The next visit tries again.
  }
}
