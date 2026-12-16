import { fileUrl } from "./request";
import type { Photo } from "./types";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Saves the original files. Browsers drop downloads that start together. */
export async function downloadPhotos(photos: Photo[]) {
  for (const photo of photos) {
    const link = document.createElement("a");
    link.href = `${fileUrl(photo.id, "original")}?download=${encodeURIComponent(photo.name)}`;
    link.download = photo.name;
    document.body.append(link);
    link.click();
    link.remove();
    if (photos.length > 1) await wait(700);
  }
}
