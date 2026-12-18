import { request } from "./request";
import { createStore } from "./store";
import { showToast } from "./toasts";
import {
  DEFAULT_SETTINGS,
  type Album,
  type Folder,
  type FolderChange,
  type Library,
  type NudityResult,
  type Photo,
  type PhotoChange,
  type Settings,
} from "./types";

type LibraryState = Library & {
  status: "loading" | "ready" | "failed";
  error?: string;
};

export const library = createStore<LibraryState>({
  status: "loading",
  photos: [],
  albums: [],
  folders: [],
  settings: DEFAULT_SETTINGS,
  space: null,
});

const REQUEST_SIZE = 100;
let loading: Promise<void> | undefined;
let loadedAt = 0;
let changesMade = 0;

export function loadLibrary() {
  loading ??= (async () => {
    const changesBefore = changesMade;
    try {
      const result = await request<Library>("/api/library");
      // Skip a copy that is older than a change made while it was loading.
      if (changesBefore === changesMade || library.get().status !== "ready") {
        library.set({ status: "ready", ...result });
      }
      loadedAt = Date.now();
    } catch (error) {
      if (library.get().status !== "ready") {
        library.set((state) => ({
          ...state,
          status: "failed",
          error: (error as Error).message,
        }));
      }
    } finally {
      loading = undefined;
    }
  })();
  return loading;
}

/** Picks up changes from other devices when the app is opened again. */
export function refreshIfOld() {
  if (Date.now() - loadedAt > 60_000) void loadLibrary();
}

const byDate = (a: Photo, b: Photo) => b.takenAt.localeCompare(a.takenAt);

export function insertPhoto(photo: Photo) {
  changesMade += 1;
  library.set((state) => ({
    ...state,
    photos: [...state.photos, photo].sort(byDate),
  }));
}

export function applyNudity({ id, ...result }: NudityResult) {
  changesMade += 1;
  library.set((state) => ({
    ...state,
    photos: state.photos.map((photo) =>
      photo.id === id ? { ...photo, ...result } : photo,
    ),
  }));
}

export async function changeSettings(change: Partial<Settings>) {
  changesMade += 1;
  library.set((state) => ({
    ...state,
    settings: { ...state.settings, ...change },
  }));
  try {
    await request("/api/settings", "PATCH", change);
  } catch (error) {
    showToast((error as Error).message);
    await loadLibrary();
  }
}

function inParts(ids: string[]) {
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += REQUEST_SIZE) {
    parts.push(ids.slice(i, i + REQUEST_SIZE));
  }
  return parts;
}

function applyChange(photo: Photo, change: PhotoChange): Photo {
  const albumIds = photo.albumIds.filter(
    (id) => id !== change.addAlbum && id !== change.removeAlbum,
  );
  if (change.addAlbum) albumIds.push(change.addAlbum);
  return {
    ...photo,
    albumIds,
    favorite: change.favorite ?? photo.favorite,
    caption: change.caption ?? photo.caption,
    blur: change.blur ?? photo.blur,
    folderId:
      change.folderId === undefined
        ? photo.folderId
        : (change.folderId ?? undefined),
    trashedAt:
      change.trashed === undefined
        ? photo.trashedAt
        : change.trashed
          ? new Date().toISOString()
          : null,
  };
}

/** Shows the change at once, then saves it. Returns false if saving failed. */
export async function changePhotos(ids: string[], change: PhotoChange) {
  changesMade += 1;
  const selected = new Set(ids);
  library.set((state) => ({
    ...state,
    photos: state.photos.map((photo) =>
      selected.has(photo.id) ? applyChange(photo, change) : photo,
    ),
  }));
  try {
    for (const part of inParts(ids)) {
      await request("/api/photos", "PATCH", { ids: part, change });
    }
    return true;
  } catch (error) {
    showToast((error as Error).message);
    await loadLibrary();
    return false;
  }
}

export async function trashPhotos(ids: string[]) {
  const saved = await changePhotos(ids, { trashed: true });
  if (!saved) return;
  showToast(
    ids.length === 1 ? "Moved to trash" : `${ids.length} items moved to trash`,
    { label: "Undo", run: () => void changePhotos(ids, { trashed: false }) },
  );
}

export async function deletePhotos(ids: string[]) {
  try {
    for (const part of inParts(ids)) {
      const { ids: deleted } = await request<{ ids: string[] }>(
        "/api/photos",
        "DELETE",
        { ids: part },
      );
      changesMade += 1;
      const gone = new Set(deleted);
      library.set((state) => ({
        ...state,
        photos: state.photos.filter((photo) => !gone.has(photo.id)),
      }));
    }
    showToast(ids.length === 1 ? "Deleted" : `${ids.length} items deleted`);
  } catch (error) {
    showToast((error as Error).message);
  }
}

export async function createAlbum(name: string) {
  const album = await request<Album>("/api/albums", "POST", { name });
  changesMade += 1;
  library.set((state) => ({ ...state, albums: [album, ...state.albums] }));
  return album;
}

export async function renameAlbum(id: string, name: string) {
  const album = await request<Album>(`/api/albums/${id}`, "PATCH", { name });
  changesMade += 1;
  library.set((state) => ({
    ...state,
    albums: state.albums.map((item) => (item.id === id ? album : item)),
  }));
}

export async function deleteAlbum(id: string) {
  await request(`/api/albums/${id}`, "DELETE");
  changesMade += 1;
  library.set((state) => ({
    ...state,
    albums: state.albums.filter((album) => album.id !== id),
  }));
}

const byName = (a: Folder, b: Folder) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

export async function createFolder(name: string) {
  const folder = await request<Folder>("/api/folders", "POST", { name });
  changesMade += 1;
  library.set((state) => ({
    ...state,
    folders: [...state.folders, folder].sort(byName),
  }));
  return folder;
}

export async function renameFolder(id: string, name: string) {
  const folder = await request<Folder>(`/api/folders/${id}`, "PATCH", { name });
  changesMade += 1;
  library.set((state) => ({
    ...state,
    folders: state.folders
      .map((item) => (item.id === id ? folder : item))
      .sort(byName),
  }));
}

/** Shows the change at once, then saves it. */
export async function changeFolder(id: string, change: FolderChange) {
  changesMade += 1;
  library.set((state) => ({
    ...state,
    folders: state.folders.map((item) =>
      item.id === id ? { ...item, ...change } : item,
    ),
  }));
  try {
    await request(`/api/folders/${id}`, "PATCH", change);
  } catch (error) {
    showToast((error as Error).message);
    await loadLibrary();
  }
}

/** Whether a photo shows in Photos: it is in no folder, or in one that shows it. */
export function inPhotos(folders: Folder[]) {
  const shown = new Set(
    folders.filter((folder) => folder.showInPhotos).map((folder) => folder.id),
  );
  return (photo: Photo) => !photo.folderId || shown.has(photo.folderId);
}

/** Deletes the folder only. Its photos go back to Photos. */
export async function deleteFolder(id: string) {
  await request(`/api/folders/${id}`, "DELETE");
  changesMade += 1;
  library.set((state) => ({
    ...state,
    folders: state.folders.filter((folder) => folder.id !== id),
    photos: state.photos.map((photo) =>
      photo.folderId === id ? { ...photo, folderId: undefined } : photo,
    ),
  }));
}

/** Takes photos out of the library, such as ones moved into Hidden. */
export function removeFromLibrary(ids: string[]) {
  changesMade += 1;
  const gone = new Set(ids);
  library.set((state) => ({
    ...state,
    photos: state.photos.filter((photo) => !gone.has(photo.id)),
  }));
}
