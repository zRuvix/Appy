import { library, insertPhoto, loadLibrary } from "./library-store";
import { readMetadata } from "./metadata";
import { keepForCheck, quickCheck, type QuickResult } from "./nudity";
import { uploadsAtOnce } from "./preferences";
import { makePreviews } from "./previews";
import { fileUrl, request } from "./request";
import { createStore } from "./store";
import { showToast } from "./toasts";
import { MAX_FILE_BYTES, type Photo } from "./types";

/** Where new uploads go. A folder keeps them out of Photos. */
export type UploadTarget = { albumId?: string | null; folderId?: string | null };

export type Upload = {
  id: number;
  file: File;
  albumId: string | null;
  folderId: string | null;
  status:
    | "waiting"
    | "preparing"
    | "uploading"
    /** Stored already, and being added to the library. Too late to cancel. */
    | "saving"
    | "done"
    | "skipped"
    | "failed";
  /** 0 to 1. */
  progress: number;
  color: string;
  aspect: number;
  thumbUrl?: string;
  /** Set once the photo is in the library. */
  photoId?: string;
  nudity?: number;
  nudityDoubt?: boolean;
  error?: string;
};

const CHECK_LIMIT_MS = 60_000;

export const uploads = createStore<Upload[]>([]);
let nextId = 1;
let running = 0;
const inProgress = new Set<string>();
const cancels = new Map<number, AbortController>();

/*
 * Copies of photos that were just uploaded. The face scanner takes them from
 * here, so it does not have to download what this device already has.
 */
const MOST_COPIES = 40;
const copies = new Map<string, Blob>();

export const hasCopy = (photoId: string) => copies.has(photoId);

export function takeCopy(photoId: string) {
  const copy = copies.get(photoId);
  copies.delete(photoId);
  return copy;
}

export const isActive = (upload: Upload) =>
  ["waiting", "preparing", "uploading", "saving"].includes(upload.status);
export const canCancel = (upload: Upload) =>
  isActive(upload) && upload.status !== "saving";

/** Progress of the current batch, or null when nothing is uploading. */
export function totalProgress(list: Upload[]) {
  if (!list.some(isActive)) return null;
  const sum = list.reduce(
    (total, item) => total + (isActive(item) ? item.progress : 1),
    0,
  );
  return sum / list.length;
}

function update(id: number, change: Partial<Upload>) {
  uploads.set((list) =>
    list.map((item) => (item.id === id ? { ...item, ...change } : item)),
  );
}

const typesByExtension: Record<string, string> = {
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
};

// Some systems leave the type empty for formats they do not know.
function withType(file: File) {
  if (file.type) return file;
  const type = typesByExtension[file.name.split(".").pop()!.toLowerCase()];
  return type
    ? new File([file], file.name, { type, lastModified: file.lastModified })
    : file;
}

export function addUploads(
  files: Iterable<File>,
  { albumId = null, folderId = null }: UploadTarget = {},
) {
  const all = [...files].map(withType);
  const accepted = all.filter((file) => /^(image|video)\//.test(file.type));
  if (accepted.length < all.length) {
    showToast("Only photos and videos can be uploaded.");
  }
  uploads.set((list) => [
    ...list,
    ...accepted.map((file): Upload => {
      const problem =
        file.size === 0
          ? "This file is empty."
          : file.size > MAX_FILE_BYTES
            ? "This file is larger than 2 GB."
            : undefined;
      return {
        id: nextId++,
        file,
        albumId,
        folderId,
        status: problem ? "failed" : "waiting",
        error: problem,
        progress: 0,
        color: "#8a857b",
        aspect: 1,
      };
    }),
  ]);
  startNext();
}

export function retryUpload(id: number) {
  update(id, { status: "waiting", progress: 0, error: undefined });
  startNext();
}

/** Takes uploads off the list, and stops the ones that are running. */
function remove(gone: Upload[]) {
  const ids = new Set(gone.map((item) => item.id));
  uploads.set((list) => list.filter((item) => !ids.has(item.id)));
  for (const item of gone) {
    cancels.get(item.id)?.abort();
    if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
  }
}

export const dismissUpload = (upload: Upload) => remove([upload]);

/** Cancels one upload, or every upload that has not been saved yet. */
export function cancelUploads(id?: number) {
  const gone = uploads
    .get()
    .filter((item) => canCancel(item) && (id === undefined || item.id === id));
  if (gone.length === 0) return;
  remove(gone);
  showToast(
    gone.length === 1 ? "Upload cancelled" : `${gone.length} uploads cancelled`,
    {
      label: "Undo",
      run: () => {
        const target = (item: Upload) => `${item.albumId}|${item.folderId}`;
        for (const key of new Set(gone.map(target))) {
          const group = gone.filter((item) => target(item) === key);
          addUploads(
            group.map((item) => item.file),
            group[0],
          );
        }
      },
    },
  );
}

export function clearFinished() {
  remove(uploads.get().filter((item) => !isActive(item)));
}

function startNext() {
  while (running < uploadsAtOnce.get()) {
    const next = uploads.get().find((item) => item.status === "waiting");
    if (!next) return;
    running += 1;
    update(next.id, { status: "preparing" });
    void run(next).finally(() => {
      running -= 1;
      startNext();
    });
  }
}

/** What the server says went wrong. A proxy in between says it in HTML. */
function problemOf(xhr: XMLHttpRequest) {
  try {
    return String(JSON.parse(xhr.responseText).error);
  } catch {
    return `The server refused the file (${xhr.status}).`;
  }
}

function put(
  url: string,
  body: Blob,
  signal: AbortSignal,
  onProgress?: (share: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", body.type);
    xhr.upload.onprogress = (event) =>
      event.lengthComputable && onProgress?.(event.loaded / event.total);
    xhr.onload = () =>
      xhr.status < 300 ? resolve() : reject(new Error(problemOf(xhr)));
    xhr.onerror = () =>
      reject(new Error("The connection to the server was lost. Try again."));
    xhr.onabort = () => reject(new Error("Cancelled"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

/** Gives up after a while. The photo is then checked again later. */
function checkInTime(images: Blob[]): Promise<QuickResult | null> {
  return Promise.race([
    quickCheck(images).catch(() => null),
    new Promise<null>((resolve) => setTimeout(resolve, CHECK_LIMIT_MS, null)),
  ]);
}

async function run({ id, file, albumId, folderId }: Upload) {
  let photoId: string | undefined;
  let fingerprint: string | undefined;
  const cancel = new AbortController();
  const { signal } = cancel;
  cancels.set(id, cancel);

  try {
    if (library.get().status !== "ready") await loadLibrary();

    const { takenAt, details } = await readMetadata(file);
    fingerprint = [file.name, file.size, takenAt].join("|");
    const twin = library
      .get()
      .photos.find(
        (photo) =>
          !photo.trashedAt &&
          [photo.name, photo.size, photo.takenAt].join("|") === fingerprint,
      );
    if (twin || inProgress.has(fingerprint)) {
      fingerprint = undefined;
      update(id, {
        status: "skipped",
        progress: 1,
        photoId: twin?.id,
        thumbUrl: twin?.hasThumb ? fileUrl(twin.id, "thumb") : undefined,
      });
      return;
    }
    inProgress.add(fingerprint);

    const { thumb, preview, width, height, color, duration, frames } =
      await makePreviews(file);
    signal.throwIfAborted();
    update(id, {
      status: "uploading",
      color,
      aspect: width / height,
      thumbUrl: thumb && URL.createObjectURL(thumb),
    });

    const checking =
      thumb && library.get().settings.blurNudity
        ? checkInTime(frames?.length ? frames : [preview ?? thumb]).then(
            (result) => {
              update(id, {
                nudity: result?.nudity,
                nudityDoubt: result?.nudityDoubt,
              });
              return result;
            },
          )
        : undefined;

    const describe = (blob: Blob) => ({ type: blob.type, size: blob.size });
    const started = await request<{ id: string }>("/api/upload", "POST", {
      original: describe(file),
      thumb: thumb && describe(thumb),
      preview: preview && describe(preview),
    });
    photoId = started.id;
    const address = `/api/upload/${photoId}`;
    signal.throwIfAborted();

    await Promise.all([
      thumb && put(`${address}/thumb`, thumb, signal),
      preview && put(`${address}/preview`, preview, signal),
      put(`${address}/original`, file, signal, (progress) =>
        update(id, { progress }),
      ),
    ]);

    const checked = await checking;
    signal.throwIfAborted();
    update(id, { status: "saving", progress: 1 });
    const photo = await request<Photo>("/api/photos", "POST", {
      id: photoId,
      name: file.name.slice(-255),
      type: file.type,
      size: file.size,
      kind: file.type.startsWith("video/") ? "video" : "image",
      width,
      height,
      duration,
      takenAt,
      color,
      hasThumb: Boolean(thumb),
      hasPreview: Boolean(preview),
      nudity: checked?.nudity,
      nudityDoubt: checked?.nudityDoubt,
      albumIds: albumId ? [albumId] : [],
      folderId: folderId ?? undefined,
      details,
    });
    if (photo.kind === "image" && photo.hasThumb && copies.size < MOST_COPIES) {
      copies.set(photo.id, preview ?? file);
    }
    if (checked?.doubted) keepForCheck(photo.id, checked.doubted);
    insertPhoto(photo);
    update(id, { status: "done", progress: 1, photoId: photo.id });
  } catch (error) {
    // A cancelled upload is off the list already, so this changes nothing.
    update(id, { status: "failed", error: (error as Error).message });
    if (photoId) {
      // The server also removes unfinished uploads itself after a day.
      request("/api/upload", "DELETE", { id: photoId }).catch(() => {});
    }
  } finally {
    cancels.delete(id);
    if (fingerprint) inProgress.delete(fingerprint);
  }
}
