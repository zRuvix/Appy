import { useMemo } from "react";
import { forgetFaces, personResolver } from "./face-groups";
import { newId } from "./id";
import { library } from "./library-store";
import type { PersonSummary } from "./people-snapshot";
import { request } from "./request";
import { isSensitive } from "./sensitive";
import { createStore, useStore } from "./store";
import { showToast } from "./toasts";
import type {
  Face,
  FaceLibrary,
  FaceRef,
  FaceScan,
  Person,
  PersonChange,
  Photo,
} from "./types";

type FacesState = FaceLibrary & { status: "loading" | "ready" | "failed" };

export const faces = createStore<FacesState>({
  status: "loading",
  enabled: false,
  people: [],
  photos: {},
});

const API = "/api/faces";
let loading: Promise<void> | undefined;

export function loadFaces() {
  loading ??= (async () => {
    try {
      faces.set({ status: "ready", ...(await request<FaceLibrary>(API)) });
    } catch {
      faces.set((state) =>
        state.status === "ready" ? state : { ...state, status: "failed" },
      );
    } finally {
      loading = undefined;
    }
  })();
  return loading;
}

/** Shows a change at once and saves it. Reloads the truth if saving fails. */
async function change(
  update: (state: FacesState) => Partial<FacesState>,
  save: () => Promise<unknown>,
) {
  faces.set((state) => ({ ...state, ...update(state) }));
  try {
    await save();
    return true;
  } catch (error) {
    showToast((error as Error).message);
    await loadFaces();
    return false;
  }
}

export const setFacesEnabled = (enabled: boolean) =>
  change(
    () => ({ enabled }),
    () => request(API, "PUT", { enabled }),
  );

export async function saveScan(scan: FaceScan) {
  await request(API, "POST", scan);
  faces.set((state) => ({
    ...state,
    people: [...state.people, ...scan.people],
    photos: {
      ...state.photos,
      ...Object.fromEntries(scan.photos.map(({ id, faces }) => [id, faces])),
    },
  }));
}

export const changePeople = (changes: PersonChange[]) => {
  const byId = new Map(changes.map((item) => [item.id, item]));
  return change(
    ({ people }) => ({
      people: people.map((person) => ({ ...person, ...byId.get(person.id) })),
    }),
    () => request(`${API}/people`, "PATCH", changes),
  );
};

/** Null as the person means "nobody I want to group". */
export function assignFaces(refs: FaceRef[], to: Person | null, isNew = false) {
  const personId = to?.id ?? null;
  const ids = new Set(refs.map((ref) => ref.faceId));
  return change(
    ({ people, photos }) => {
      const next = { ...photos };
      for (const photoId of new Set(refs.map((ref) => ref.photoId))) {
        next[photoId] = (next[photoId] ?? []).map((face) =>
          ids.has(face.id) ? { ...face, personId, checked: true } : face,
        );
      }
      return { photos: next, people: to && isNew ? [...people, to] : people };
    },
    () =>
      request(API, "PATCH", {
        faces: refs,
        personId,
        newPerson: isNew ? to : undefined,
      }),
  );
}

export const newPerson = (name: string): Person => ({
  id: newId(),
  name,
  hidden: false,
  separate: true,
});

export async function mergePeople(from: Person, into: Person) {
  const name = into.name || from.name;
  const saved = await changePeople([
    { id: from.id, mergedInto: into.id },
    { id: into.id, name },
  ]);
  if (!saved) return;
  showToast(name ? `Merged into ${name}` : "Merged", {
    label: "Undo",
    run: () =>
      void changePeople([
        { id: from.id, mergedInto: null, separate: true },
        { id: into.id, name: into.name, separate: true },
      ]),
  });
}

export async function deleteFaceData() {
  const deleted = await change(
    () => ({ enabled: false, people: [], photos: {} }),
    () => request(API, "DELETE"),
  );
  forgetFaces();
  if (deleted) showToast("All face data deleted");
}

export type PersonGroup = {
  person: Person;
  /** In the same order as the library, newest first. */
  photos: Photo[];
  refs: FaceRef[];
  cover: { photo: Photo; face: Face };
};

/** Everyone who appears in a photo outside the trash, most photos first. */
export function groupPeople(photos: Photo[], state: FaceLibrary) {
  const resolve = personResolver(state.people);
  const groups = new Map<string, PersonGroup>();
  // A large face makes a clear cover, and a blurred photo is the last choice.
  const { settings } = library.get();
  const area = ({ photo, face }: PersonGroup["cover"]) =>
    (isSensitive(photo, settings) ? 1e-9 : 1) *
    Math.min(photo.width, 2000) ** 2 *
    face.box[2] *
    face.box[3];
  for (const photo of photos) {
    if (photo.trashedAt) continue;
    for (const face of state.photos[photo.id] ?? []) {
      const person = resolve(face.personId);
      if (!person) continue;
      const ref = { photoId: photo.id, faceId: face.id };
      const cover = { photo, face };
      const group = groups.get(person.id);
      if (!group) {
        groups.set(person.id, { person, photos: [photo], refs: [ref], cover });
        continue;
      }
      if (group.photos.at(-1) !== photo) group.photos.push(photo);
      group.refs.push(ref);
      if (area(cover) > area(group.cover)) group.cover = cover;
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.photos.length - a.photos.length ||
      a.person.name.localeCompare(b.person.name),
  );
}

export const toSummary = ({
  person,
  photos,
  cover: { photo, face },
}: PersonGroup): PersonSummary => ({
  id: person.id,
  name: person.name,
  count: photos.length,
  cover: {
    photo: {
      id: photo.id,
      width: photo.width,
      height: photo.height,
      color: photo.color,
      hasPreview: photo.hasPreview,
    },
    face: { box: face.box },
  },
});

export const summarize = (photos: Photo[], state: FaceLibrary) =>
  groupPeople(photos, state)
    .filter(({ person }) => !person.hidden)
    .map(toSummary);

export function usePeople() {
  const { photos } = useStore(library);
  const state = useStore(faces);
  return useMemo(() => groupPeople(photos, state), [photos, state]);
}

/** The names of the people in each photo, for search. */
export function useNamesByPhoto() {
  const state = useStore(faces);
  return useMemo(() => {
    const resolve = personResolver(state.people);
    const names = new Map<string, string>();
    for (const [id, found] of Object.entries(state.photos)) {
      const text = found
        .map((face) => resolve(face.personId)?.name)
        .filter(Boolean)
        .join(" ");
      if (text) names.set(id, text);
    }
    return names;
  }, [state]);
}
