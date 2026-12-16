import { encodeFace, findMerges, matchFaces } from "./face-groups";
import type { FoundFace, WorkerReply, WorkerRequest } from "./face-worker";
import {
  changePeople,
  faces,
  loadFaces,
  saveScan,
  summarize,
} from "./faces-store";
import { newId } from "./id";
import { library } from "./library-store";
import { saveSnapshot } from "./people-snapshot";
import { loadPicture } from "./photo-file";
import { createStore } from "./store";
import type { FaceScan, Photo } from "./types";
import { hasCopy, takeCopy, totalProgress, uploads } from "./uploads";

/*
 * Finds the faces in new photos while they upload, and in older photos that
 * have none saved yet. Everything found is stored, so each photo is only ever
 * scanned once.
 */

type ScanState = { done: number; total: number; error?: string } | null;
export const scan = createStore<ScanState>(null);

// The first photos are saved one by one, so their faces show up right away.
const SAVE_AT_ONCE = 8;
const SAVE_EVERY = 5;
const KEEP_READY_MS = 2 * 60 * 1000;
const START_DELAY_MS = 600;

class StopScan extends Error {}

let worker: Worker | undefined;
let resting: ReturnType<typeof setTimeout>;
let running = false;
let stopped = false;
let lastId = 0;

function getWorker() {
  worker ??= new Worker(new URL("./face-worker.ts", import.meta.url), {
    type: "module",
  });
  return worker;
}

/** The models use a lot of memory, so let them go after a quiet while. */
function restLater(delay = KEEP_READY_MS) {
  clearTimeout(resting);
  resting = setTimeout(() => {
    if (running) return;
    worker?.terminate();
    worker = undefined;
  }, delay);
}

/** Loads the models while the first photo is still uploading. */
function getReady() {
  if (worker || stopped || !faces.get().enabled) return;
  const message: WorkerRequest = { id: 0 };
  getWorker().postMessage(message);
  restLater();
}

function find(photo: Blob) {
  const current = getWorker();
  const id = (lastId += 1);
  return new Promise<FoundFace[] | null>((resolve, reject) => {
    const finish = () => {
      current.removeEventListener("message", onMessage);
      current.removeEventListener("error", onError);
    };
    const onMessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.id !== id) return;
      finish();
      if ("faces" in data) resolve(data.faces);
      else if (data.failed === "photo") resolve(null);
      else {
        console.error(data.message);
        reject(new StopScan("Face scanning could not start in this browser."));
      }
    };
    const onError = () => {
      finish();
      reject(new StopScan("Face scanning stopped. Try again."));
    };
    current.addEventListener("message", onMessage);
    current.addEventListener("error", onError);
    const message: WorkerRequest = { id, photo };
    current.postMessage(message);
  });
}

async function getFile(photo: Photo) {
  const copy = takeCopy(photo.id);
  if (copy) return copy;
  const picture = await loadPicture(photo);
  if (picture) return picture;
  if (!navigator.onLine) throw new StopScan("You seem to be offline.");
  return null;
}

// Files that could not be read are tried again when the app next opens.
const skipped = new Set<string>();

function waiting() {
  const state = faces.get();
  if (state.status !== "ready" || !state.enabled) return [];
  return library
    .get()
    .photos.filter(
      (photo) =>
        photo.kind === "image" &&
        photo.hasThumb &&
        !photo.trashedAt &&
        !state.photos[photo.id] &&
        !skipped.has(photo.id),
    );
}

async function run() {
  // Another tab may have scanned in the meantime.
  await loadFaces();
  let batch: FaceScan = { photos: [], people: [] };
  const save = async () => {
    if (batch.photos.length === 0 || !faces.get().enabled) return;
    await saveScan(batch);
    batch = { photos: [], people: [] };
  };

  let done = 0;
  for (;;) {
    const inBatch = new Set(batch.photos.map((item) => item.id));
    const left = waiting().filter((item) => !inBatch.has(item.id));
    // What was just uploaded goes before older photos.
    const photo = left.find((item) => hasCopy(item.id)) ?? left[0];
    if (!photo) break;
    scan.set({ done, total: done + left.length });

    const file = await getFile(photo);
    const found = file && (await find(file));
    if (!found) skipped.add(photo.id);
    else {
      const state = faces.get();
      const { faces: matched, people } = matchFaces(
        found.map(({ box, descriptor }) => ({
          id: newId(),
          box,
          code: encodeFace(descriptor),
        })),
        {
          enabled: true,
          people: [...state.people, ...batch.people],
          photos: {
            ...state.photos,
            ...Object.fromEntries(
              batch.photos.map((item) => [item.id, item.faces]),
            ),
          },
        },
      );
      batch.photos.push({ id: photo.id, faces: matched });
      batch.people.push(...people);
    }
    done += 1;
    if (done <= SAVE_AT_ONCE || batch.photos.length >= SAVE_EVERY) {
      await save();
    }
  }
  await save();
  if (done > 0 && faces.get().enabled) {
    const merges = findMerges(faces.get());
    if (merges.length > 0) await changePeople(merges);
  }
}

async function start() {
  if (running || stopped || waiting().length === 0) return;
  running = true;
  clearTimeout(resting);
  try {
    if (navigator.locks) {
      // Only one tab scans at a time.
      await navigator.locks.request(
        "appy-faces",
        { ifAvailable: true },
        async (lock) => {
          if (lock) await run();
        },
      );
    } else await run();
    scan.set(null);
  } catch (error) {
    // Turning scanning off in the middle of a photo is not a problem.
    if (!faces.get().enabled) return scan.set(null);
    stopped = true;
    const message = (error as Error).message;
    scan.set((state) => ({ done: 0, total: 0, ...state, error: message }));
  } finally {
    running = false;
    restLater(stopped ? 0 : undefined);
  }
}

export function retryScan() {
  stopped = false;
  scan.set(null);
  void start();
}

/** Scans now and whenever new photos arrive. Returns a stop function. */
export function watchForFaces() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Uploads report progress all the time, so do not restart the wait.
  const soon = () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      if (totalProgress(uploads.get()) !== null) getReady();
      void start();
      if (library.get().status === "ready" && faces.get().status === "ready") {
        saveSnapshot(summarize(library.get().photos, faces.get()));
      }
    }, START_DELAY_MS);
  };
  const stops = [library, faces, uploads].map((store) =>
    (store as typeof library).subscribe(soon),
  );
  void loadFaces();
  return () => {
    clearTimeout(timer);
    stops.forEach((stop) => stop());
  };
}
