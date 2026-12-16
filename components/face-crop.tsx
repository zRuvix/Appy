import { fileUrl } from "@/lib/request";
import type { PersonSummary } from "@/lib/people-snapshot";

const MARGIN = 1.6;
const THUMB_EDGE = 640;

/** A round cut-out of one face. The parent decides how large it is. */
export function FaceCrop({
  photo,
  face,
  pixels,
}: {
  photo: PersonSummary["cover"]["photo"];
  face: PersonSummary["cover"]["face"];
  /** About how wide it is on screen, to pick a sharp enough file. */
  pixels: number;
}) {
  const [left, top, width, height] = face.box;
  const side = Math.min(
    Math.max(width * photo.width, height * photo.height) * MARGIN,
    photo.width,
    photo.height,
  );
  const start = (from: number, size: number, full: number) =>
    Math.min(full - side, Math.max(0, (from + size / 2) * full - side / 2));
  const percent = (value: number) => `${(value / side) * 100}%`;

  const inThumb =
    side * Math.min(1, THUMB_EDGE / Math.max(photo.width, photo.height));
  const variant =
    inThumb >= pixels ? "thumb" : photo.hasPreview ? "preview" : "original";

  return (
    <span
      style={{ backgroundColor: photo.color }}
      className="relative block aspect-square size-full overflow-hidden rounded-full"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- private file */}
      <img
        src={fileUrl(photo.id, variant)}
        alt=""
        loading="lazy"
        draggable={false}
        style={{
          width: percent(photo.width),
          height: percent(photo.height),
          left: `-${percent(start(left, width, photo.width))}`,
          top: `-${percent(start(top, height, photo.height))}`,
        }}
        className="absolute max-w-none"
      />
    </span>
  );
}
