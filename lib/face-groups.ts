import { newId } from "./id";
import type { Face, FaceLibrary, Person, PersonChange } from "./types";

/*
 * Decides which faces belong to the same person. Each face is a list of 128
 * numbers, and the same person gives lists that lie close together.
 */

/** Same person below this distance. The model's authors suggest 0.6. */
const SAME_PERSON = 0.5;
/** Whole groups have to be closer than single faces before they merge. */
const SAME_GROUP = 0.42;
const NEAREST = 3;

// The numbers are between about -0.6 and 0.6, so each one fits in a byte.
const STEPS = 200;

export function encodeFace(descriptor: Float32Array) {
  const bytes = Uint8Array.from(descriptor, (value) =>
    Math.max(-127, Math.min(127, Math.round(value * STEPS))),
  );
  return btoa(String.fromCharCode(...bytes));
}

const decoded = new Map<string, Float32Array>();
function decodeFace(code: string) {
  let values = decoded.get(code);
  if (!values) {
    const bytes = Uint8Array.from(atob(code), (char) => char.charCodeAt(0));
    values = Float32Array.from(
      new Int8Array(bytes.buffer),
      (value) => value / STEPS,
    );
    decoded.set(code, values);
  }
  return values;
}

export const forgetFaces = () => decoded.clear();

function distance(a: Float32Array, b: Float32Array) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

/** Follows merges to the person who is shown. */
export function personResolver(people: Person[]) {
  const byId = new Map(people.map((person) => [person.id, person]));
  return (id: string | null) => {
    let person = id ? byId.get(id) : undefined;
    for (let steps = 0; person?.mergedInto && steps < 50; steps += 1) {
      person = byId.get(person.mergedInto);
    }
    return person;
  };
}

/** Gives each new face a person, making new people where none is close. */
export function matchFaces(
  found: Pick<Face, "id" | "box" | "code">[],
  library: FaceLibrary,
): { faces: Face[]; people: Person[] } {
  const resolve = personResolver(library.people);
  const nearest = found.map(() => new Map<string, number[]>());
  for (const faces of Object.values(library.photos)) {
    for (const known of faces) {
      const person = resolve(known.personId);
      if (!person) continue;
      const values = decodeFace(known.code);
      found.forEach((face, index) => {
        const list = nearest[index].get(person.id) ?? [];
        list.push(distance(decodeFace(face.code), values));
        list.sort((a, b) => a - b).splice(NEAREST);
        nearest[index].set(person.id, list);
      });
    }
  }

  // The closest pair goes first. Nobody appears twice in one photo.
  const pairs = nearest
    .flatMap((people, index) =>
      [...people].map(([personId, list]) => ({
        index,
        personId,
        distance: list.reduce((sum, value) => sum + value, 0) / list.length,
      })),
    )
    .filter((pair) => pair.distance < SAME_PERSON)
    .sort((a, b) => a.distance - b.distance);
  const chosen = new Map<number, string>();
  const used = new Set<string>();
  for (const { index, personId } of pairs) {
    if (chosen.has(index) || used.has(personId)) continue;
    chosen.set(index, personId);
    used.add(personId);
  }

  const people: Person[] = [];
  const faces = found.map((face, index) => {
    let personId = chosen.get(index);
    if (!personId) {
      personId = newId();
      people.push({ id: personId, name: "", hidden: false });
    }
    return { ...face, personId };
  });
  return { faces, people };
}

/** Finds groups that turned out to be one person once more photos came in. */
export function findMerges(library: FaceLibrary): PersonChange[] {
  const resolve = personResolver(library.people);
  type Group = {
    person: Person;
    sum: Float32Array;
    count: number;
    photos: Set<string>;
  };
  const groups = new Map<string, Group>();
  for (const [photoId, faces] of Object.entries(library.photos)) {
    for (const face of faces) {
      const person = resolve(face.personId);
      if (!person || person.separate) continue;
      let group = groups.get(person.id);
      if (!group) {
        group = {
          person,
          sum: new Float32Array(128),
          count: 0,
          photos: new Set(),
        };
        groups.set(person.id, group);
      }
      const values = decodeFace(face.code);
      values.forEach((value, i) => (group.sum[i] += value));
      group.count += 1;
      group.photos.add(photoId);
    }
  }

  // Named people come first and then large groups, and those absorb the rest.
  const ordered = [...groups.values()].sort(
    (a, b) =>
      Number(Boolean(b.person.name)) - Number(Boolean(a.person.name)) ||
      b.count - a.count,
  );
  const kept: Group[] = [];
  const changes: PersonChange[] = [];
  for (const group of ordered) {
    const center = group.sum.map((value) => value / group.count);
    let best: Group | undefined;
    let bestDistance = SAME_GROUP;
    for (const other of kept) {
      if (other.person.name && group.person.name) continue;
      const apart = distance(
        center,
        other.sum.map((value) => value / other.count),
      );
      if (apart >= bestDistance || !group.photos.isDisjointFrom(other.photos)) {
        continue;
      }
      best = other;
      bestDistance = apart;
    }
    if (!best) {
      kept.push(group);
      continue;
    }
    changes.push({ id: group.person.id, mergedInto: best.person.id });
    group.sum.forEach((value, i) => (best.sum[i] += value));
    best.count += group.count;
    group.photos.forEach((id) => best.photos.add(id));
  }
  return changes;
}
