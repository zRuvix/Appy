import { lastActive, noteActivity } from "./activity";
import { clearSnapshot } from "./people-snapshot";
import { autoLock } from "./preferences";
import { request } from "./request";
import { totalProgress, uploads } from "./uploads";

/** Locks this device, or all of them. The caller then opens the lock page. */
export async function lock(everyone = false) {
  await request(everyone ? "/api/session/everyone" : "/api/session", "DELETE");
  clearSnapshot();
}

/** A full page load also clears the photos from memory. */
export function openLockPage() {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/unlock");
}

const CHECK_EVERY_MS = 10_000;

const isBusy = () =>
  totalProgress(uploads.get()) !== null ||
  document.querySelector("[data-busy]") !== null ||
  [...document.querySelectorAll("video")].some((video) => !video.paused);

/**
 * Locks this device after a while without use, also when the app was closed
 * in between. Uploads, slideshows and playing videos count as use.
 */
export function watchForIdle() {
  let locking = false;
  const check = async () => {
    const minutes = autoLock.get();
    if (minutes === 0 || locking) return;
    if (isBusy()) return noteActivity();
    if (Date.now() - lastActive() < minutes * 60_000) return;
    locking = true;
    try {
      await lock();
      openLockPage();
    } catch {
      // Offline. The next check tries again.
      locking = false;
    }
  };
  // Choosing this setting for the first time starts the clock.
  if (lastActive() === 0) noteActivity();
  void check();

  const note = () => noteActivity();
  const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
  const timer = setInterval(check, CHECK_EVERY_MS);
  const stopWatching = autoLock.subscribe(note);
  events.forEach((name) =>
    window.addEventListener(name, note, { passive: true }),
  );
  document.addEventListener("visibilitychange", check);
  return () => {
    clearInterval(timer);
    stopWatching();
    events.forEach((name) => window.removeEventListener(name, note));
    document.removeEventListener("visibilitychange", check);
  };
}
