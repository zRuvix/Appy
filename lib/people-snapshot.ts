import { createStore } from "./store";
import type { Face, Photo } from "./types";

/** What one circle on the People page needs. */
export type PersonSummary = {
  id: string;
  name: string;
  count: number;
  cover: {
    photo: Pick<Photo, "id" | "width" | "height" | "color" | "hasPreview">;
    face: Pick<Face, "box">;
  };
};

/*
 * The People page as it last looked on this device, so it shows at once while
 * the real data loads. It has names and where faces are, but not what they
 * look like, and it is removed when Appy is locked.
 */
const KEY = "people";
const MOST = 120;

export const snapshot = createStore<PersonSummary[]>([]);

if (typeof window !== "undefined") {
  try {
    snapshot.set(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    // Storage can be blocked. The page then waits for the real data.
  }
}

export function saveSnapshot(people: PersonSummary[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(people.slice(0, MOST)));
  } catch {
    // It only saves time, so it is fine to go without.
  }
}

export function clearSnapshot() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}
