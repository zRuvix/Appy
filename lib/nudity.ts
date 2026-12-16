import { applyNudity, library } from "./library-store";
import type { NudityReply, NudityRequest } from "./nudity-worker";
import { loadPicture } from "./photo-file";
import { request } from "./request";
import { createStore } from "./store";
import type { NudityResult, Photo } from "./types";

/*
 * Checks pictures for nudity. New uploads get a quick check before they are
 * added to the library, so they never show up unblurred first. Suspicious
 * ones stay blurred until a careful check in the background. Older photos go
 * through the same steps, and the result is stored, so it happens only once.
 */

const KEEP_READY_MS = 2 * 60 * 1000;
const START_DELAY_MS = 800;
const SAVE_EVERY = 10;

let worker: Worker | undefined;
let resting: ReturnType<typeof setTimeout>;
let lastId = 0;
let open = 0;

function restLater() {
  clearTimeout(resting);
  resting = setTimeout(() => {
    if (open > 0) return;
    worker?.terminate();
    worker = undefined;
  }, KEEP_READY_MS);
}

class SetupError extends Error {}

type Found = { score: number; worst: number };
type Question =
  { kind: "quick"; images: Blob[] } | { kind: "careful"; image: Blob };

/** Asks the worker. Gives null when the picture is unreadable. */
function ask(question: Question) {
  worker ??= new Worker(new URL("./nudity-worker.ts", import.meta.url), {
    type: "module",
  });
  const current = worker;
  const id = (lastId += 1);
  open += 1;
  return new Promise<Found | null>((resolve, reject) => {
    const finish = () => {
      open -= 1;
      restLater();
      current.removeEventListener("message", onMessage);
      current.removeEventListener("error", onError);
    };
    const onMessage = ({ data }: MessageEvent<NudityReply>) => {
      if (data.id !== id) return;
      finish();
      if ("score" in data) resolve(data);
      else if (data.failed === "image") resolve(null);
      else {
        console.error(data.message);
        reject(new SetupError("Nudity detection could not start."));
      }
    };
    const onError = () => {
      finish();
      if (worker === current) worker = undefined;
      reject(new SetupError("Nudity detection stopped."));
    };
    current.addEventListener("message", onMessage);
    current.addEventListener("error", onError);
    const message: NudityRequest = { id, ...question };
    current.postMessage(message);
  });
}

/** Below this, the quick model is sure enough that there is no nudity. */
const SUSPICIOUS = 0.25;

export type QuickResult = Pick<Photo, "nudity" | "nudityDoubt"> & {
  /** The picture that the careful check should look at. */
  doubted?: Blob;
};

export async function quickCheck(images: Blob[]): Promise<QuickResult | null> {
  const found = await ask({ kind: "quick", images });
  if (!found) return null;
  return found.score < SUSPICIOUS
    ? { nudity: 0, nudityDoubt: false }
    : {
        nudity: Math.round(found.score * 1000) / 1000,
        nudityDoubt: true,
        doubted: images[found.worst],
      };
}

/*
 * Pictures of new uploads that wait for the careful check. They save a
 * download, and for videos they are the very frame that looked suspicious.
 */
const MOST_COPIES = 40;
const copies = new Map<string, Blob>();
export function keepForCheck(photoId: string, picture: Blob) {
  if (copies.size < MOST_COPIES) copies.set(photoId, picture);
}

type CheckState = { done: number; total: number; error?: string } | null;
export const nudityCheck = createStore<CheckState>(null);

const skipped = new Set<string>();

function waiting() {
  const { status, settings, photos } = library.get();
  if (status !== "ready" || !settings.blurNudity) return [];
  return photos.filter(
    (photo) =>
      photo.hasThumb &&
      !photo.trashedAt &&
      (photo.nudity === undefined || photo.nudityDoubt) &&
      !skipped.has(photo.id),
  );
}

async function checkPhoto(photo: Photo): Promise<NudityResult | null> {
  const { id } = photo;
  const picture = copies.get(id) ?? (await loadPicture(photo));
  if (!picture) return null;
  if (photo.nudity === undefined) {
    const result = await quickCheck([picture]);
    if (!result) return null;
    if (result.nudityDoubt) keepForCheck(id, picture);
    return { id, nudity: result.nudity!, nudityDoubt: result.nudityDoubt! };
  }
  const found = await ask({ kind: "careful", image: picture });
  copies.delete(id);
  return (
    found && {
      id,
      nudity: Math.min(1, Math.round(found.score * 1000) / 1000),
      nudityDoubt: false,
    }
  );
}

async function run() {
  let unsaved = new Map<string, NudityResult>();
  const save = async () => {
    if (unsaved.size === 0) return;
    const scores = [...unsaved.values()];
    unsaved = new Map();
    await request("/api/nudity", "POST", { scores });
  };
  let done = 0;
  for (;;) {
    const left = waiting();
    // Every photo gets its quick check first, so nudity is blurred early.
    const photo = left.find((item) => item.nudity === undefined) ?? left[0];
    if (!photo) break;
    nudityCheck.set({ done, total: done + left.length });
    const result = await checkPhoto(photo);
    if (!result) skipped.add(photo.id);
    else {
      applyNudity(result);
      unsaved.set(result.id, result);
    }
    if (!result?.nudityDoubt) done += 1;
    if (unsaved.size >= SAVE_EVERY) await save();
  }
  await save();
}

let running = false;
let stopped = false;

async function start() {
  if (running || stopped || waiting().length === 0) return;
  running = true;
  try {
    if (navigator.locks) {
      await navigator.locks.request(
        "appy-nudity",
        { ifAvailable: true },
        async (lock) => {
          if (lock) await run();
        },
      );
    } else await run();
    nudityCheck.set(null);
  } catch (error) {
    stopped = true;
    const message = (error as Error).message;
    nudityCheck.set({ done: 0, total: 0, error: message });
  } finally {
    running = false;
  }
}

export function retryNudityCheck() {
  stopped = false;
  nudityCheck.set(null);
  void start();
}

/** Checks older photos now and when new ones appear. Returns a stop function. */
export function watchForNudity() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      void start();
    }, START_DELAY_MS);
  };
  const stop = library.subscribe(soon);
  soon();
  return () => {
    clearTimeout(timer);
    stop();
  };
}
