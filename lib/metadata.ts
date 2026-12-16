import type { PhotoDetails } from "./types";

/*
 * Reads what a file knows about itself: when and where it was taken, and with
 * which camera. Runs in the browser, before the upload starts.
 */

type Tag = { value?: unknown; description?: string | number } | undefined;

function text(tag: Tag) {
  const value = String(tag?.description ?? "").trim();
  return value ? value.slice(0, 200) : undefined;
}

function number(tag: Tag) {
  const value = tag?.value;
  const result =
    Array.isArray(value) && value.length === 2
      ? Number(value[0]) / Number(value[1])
      : Number(Array.isArray(value) ? value[0] : value);
  return Number.isFinite(result) && result > 0
    ? Math.round(result * 100) / 100
    : undefined;
}

function coordinate(value: unknown, limit: number) {
  return typeof value === "number" && Math.abs(value) <= limit
    ? value
    : undefined;
}

/** Turns "2024:05:01 18:30:00" into "2024-05-01T18:30:00". */
function parseExifDate(value: string | undefined) {
  const match = value?.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
  if (!match) return undefined;
  const [, year, month, day, hour, minute, second] = match;
  const date = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  return Number.isNaN(Date.parse(date)) ? undefined : date;
}

function toLocalDate(time: number) {
  const date = new Date(time);
  return new Date(time - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 19);
}

export async function readMetadata(
  file: File,
): Promise<{ takenAt: string; details: PhotoDetails }> {
  const fallback = { takenAt: toLocalDate(file.lastModified), details: {} };
  if (!file.type.startsWith("image/")) return fallback;

  try {
    const { default: ExifReader } = await import("exifreader");
    const tags = ExifReader.load(await file.arrayBuffer(), { expanded: true });
    const exif = (tags.exif ?? {}) as Record<string, Tag>;

    const make = text(exif.Make);
    const model = text(exif.Model);
    const details: PhotoDetails = {
      // Many cameras repeat the maker in the model, as in "Canon EOS R6".
      camera:
        make && model && !model.toLowerCase().startsWith(make.toLowerCase())
          ? `${make} ${model}`.slice(0, 200)
          : (model ?? make),
      lens: text(exif.LensModel),
      aperture: number(exif.FNumber),
      shutter: text(exif.ExposureTime),
      iso: number(exif.ISOSpeedRatings),
      focalLength: number(exif.FocalLength),
    };
    const latitude = coordinate(tags.gps?.Latitude, 90);
    const longitude = coordinate(tags.gps?.Longitude, 180);
    if (latitude !== undefined && longitude !== undefined) {
      Object.assign(details, { latitude, longitude });
    }

    return {
      takenAt:
        parseExifDate(text(exif.DateTimeOriginal)) ??
        parseExifDate(text(exif.DateTime)) ??
        fallback.takenAt,
      details,
    };
  } catch {
    // Screenshots and edited files often carry no metadata at all.
    return fallback;
  }
}
