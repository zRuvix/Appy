import type { Photo } from "./types";

export type Memory = { years: number; photos: Photo[] };

const DAY = 24 * 60 * 60 * 1000;
const DAYS_AROUND = 3;

/** Photos from this time of year in earlier years, the latest year first. */
export function findMemories(photos: Photo[], now: Date): Memory[] {
  const groups = new Map<number, Photo[]>();
  for (const photo of photos) {
    if (photo.trashedAt) continue;
    const taken = new Date(photo.takenAt);
    const years = Math.round(
      (now.getTime() - taken.getTime()) / (365.2425 * DAY),
    );
    if (years < 1) continue;
    const sameDay = new Date(now);
    sameDay.setFullYear(now.getFullYear() - years);
    taken.setHours(0, 0, 0, 0);
    sameDay.setHours(0, 0, 0, 0);
    const days = Math.round((taken.getTime() - sameDay.getTime()) / DAY);
    if (Math.abs(days) > DAYS_AROUND) continue;
    groups.set(years, [...(groups.get(years) ?? []), photo]);
  }
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([years, found]) => ({ years, photos: found.reverse() }));
}
