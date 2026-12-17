import { loadLibrary, removeFromLibrary } from "./library-store";
import { request } from "./request";
import { createStore } from "./store";
import { showToast } from "./toasts";
import type { Photo } from "./types";

/**
 * Hidden photos never enter the library store. They are loaded here only
 * while Hidden is open on this device, and dropped when it closes.
 */
type HiddenState = {
  status: "loading" | "setup" | "locked" | "open" | "failed";
  photos: Photo[];
  error?: string;
};

export const hidden = createStore<HiddenState>({
  status: "loading",
  photos: [],
});

type Answer = { pinSet: boolean; open: boolean; photos: Photo[] };

export async function loadHidden() {
  try {
    const answer = await request<Answer>("/api/hidden");
    hidden.set({
      status: !answer.pinSet ? "setup" : answer.open ? "open" : "locked",
      photos: answer.photos,
    });
    return answer;
  } catch (error) {
    hidden.set({
      status: "failed",
      photos: [],
      error: (error as Error).message,
    });
    return null;
  }
}

/** Whether a PIN is set, so photos can be hidden. */
export async function hasHiddenPin() {
  const answer = await request<Answer>("/api/hidden");
  return answer.pinSet;
}

export async function openHidden(pin: string) {
  await request("/api/hidden/open", "POST", { pin });
  await loadHidden();
}

/** Closes Hidden on this device and forgets its photos. */
export function closeHidden() {
  hidden.set({ status: "loading", photos: [] });
  // Sent with keepalive, so it also arrives when the page is closing.
  void fetch("/api/hidden/open", { method: "DELETE", keepalive: true }).catch(
    () => {},
  );
}

export async function setHiddenPin(pin: string, password: string) {
  await request("/api/hidden/pin", "PUT", { pin, password });
}

/** A Hidden request failed because it closed in the meantime. */
function handle(error: unknown) {
  const message = (error as Error).message;
  if (message === "Hidden is locked.") {
    hidden.set({ status: "locked", photos: [] });
  }
  showToast(message);
}

export async function hidePhotos(ids: string[]) {
  try {
    await request("/api/photos", "PATCH", { ids, change: { hidden: true } });
    removeFromLibrary(ids);
    showToast(
      ids.length === 1
        ? "Moved to Hidden"
        : `${ids.length} items moved to Hidden`,
    );
  } catch (error) {
    const message = (error as Error).message;
    const needsPin = message.startsWith("Set a PIN");
    showToast(
      needsPin ? "Set a PIN for Hidden first." : message,
      needsPin
        ? {
            label: "Set PIN",
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            run: () => window.location.assign("/hidden"),
          }
        : undefined,
    );
  }
}

function forget(ids: string[]) {
  const gone = new Set(ids);
  hidden.set((state) => ({
    ...state,
    photos: state.photos.filter((photo) => !gone.has(photo.id)),
  }));
}

export async function unhidePhotos(ids: string[]) {
  try {
    await request("/api/photos", "PATCH", { ids, change: { hidden: false } });
    forget(ids);
    await loadLibrary();
    showToast(
      ids.length === 1
        ? "Back in Photos"
        : `${ids.length} items back in Photos`,
    );
  } catch (error) {
    handle(error);
  }
}

/** Deletes for good. Hidden has no trash, so this goes through it at once. */
export async function deleteHidden(ids: string[]) {
  try {
    await request("/api/photos", "PATCH", { ids, change: { trashed: true } });
    await request("/api/photos", "DELETE", { ids });
    forget(ids);
    showToast(ids.length === 1 ? "Deleted" : `${ids.length} items deleted`);
  } catch (error) {
    handle(error);
  }
}
