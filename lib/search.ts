import { looksLike, type ColorName } from "./colors";
import type { Photo } from "./types";

/** Narrows the photos besides the words typed in the search box. */
export type Filters = {
  /** Every one of these people is in the photo. */
  people: string[];
  /** "2024-05-01", taken on or after this day. */
  from: string;
  /** Taken on or before this day. */
  to: string;
  camera: string;
  location: "any" | "with" | "without";
  favorites: boolean;
  /** Its average colour reads as this. */
  color: ColorName | "";
};

export const NO_FILTERS: Filters = {
  people: [],
  from: "",
  to: "",
  camera: "",
  location: "any",
  favorites: false,
  color: "",
};

/** How many filters are on, for the badge on the Filters button. */
export const countFilters = (filters: Filters) =>
  filters.people.length +
  Number(Boolean(filters.from || filters.to)) +
  Number(Boolean(filters.camera)) +
  Number(filters.location !== "any") +
  Number(filters.favorites) +
  Number(Boolean(filters.color));

export const hasLocation = (photo: Photo) =>
  photo.details.latitude !== undefined && photo.details.longitude !== undefined;

/**
 * Whether a photo passes the filters. `photosOf` gives the ids of the
 * photos each person is in.
 */
export function passes(
  photo: Photo,
  filters: Filters,
  photosOf: Map<string, Set<string>>,
) {
  // takenAt is local time as text, so the day is its first ten characters.
  const day = photo.takenAt.slice(0, 10);
  if (filters.from && day < filters.from) return false;
  if (filters.to && day > filters.to) return false;
  if (filters.camera && photo.details.camera !== filters.camera) return false;
  if (filters.favorites && !photo.favorite) return false;
  if (filters.color && !looksLike(photo.color, filters.color)) return false;
  if (filters.location !== "any") {
    if (hasLocation(photo) !== (filters.location === "with")) return false;
  }
  return filters.people.every((id) => photosOf.get(id)?.has(photo.id));
}

/** The cameras in the library, most used first. */
export function camerasIn(photos: Photo[]) {
  const counts = new Map<string, number>();
  for (const photo of photos) {
    const camera = photo.details.camera;
    if (camera) counts.set(camera, (counts.get(camera) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([camera]) => camera);
}
