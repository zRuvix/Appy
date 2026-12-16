const KEY = "last-active";
const SAVE_EVERY_MS = 5_000;

let savedAt = 0;

/** Notes that someone is using the app. All tabs share this. */
export function noteActivity(now = Date.now()) {
  if (now - savedAt < SAVE_EVERY_MS) return;
  savedAt = now;
  try {
    localStorage.setItem(KEY, String(now));
  } catch {
    // Without storage, this tab only knows about itself.
  }
}

export function lastActive() {
  try {
    return Math.max(savedAt, Number(localStorage.getItem(KEY)));
  } catch {
    return savedAt;
  }
}
