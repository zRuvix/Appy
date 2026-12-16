import { fileUrl } from "./request";
import type { Photo } from "./types";

/** Fetches the sharpest picture this browser can show, or null. */
export async function loadPicture(photo: Photo) {
  const variant =
    photo.kind === "video"
      ? "thumb"
      : photo.hasPreview
        ? "preview"
        : "original";
  const response = await fetch(fileUrl(photo.id, variant)).catch(() => null);
  return response?.ok ? response.blob() : null;
}
