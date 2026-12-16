/* Makes the small versions of a photo or video in the browser. */

const THUMB_EDGE = 640;
const PREVIEW_EDGE = 2048;
const FRAMES = 8;

export type Previews = {
  width: number;
  height: number;
  duration?: number;
  color: string;
  thumb?: Blob;
  preview?: Blob;
  /** Pictures from all over a video, for checking what it shows. */
  frames?: Blob[];
};

type Source = { image: CanvasImageSource; width: number; height: number };

function draw({ image, width, height }: Source, edge: number) {
  const scale = Math.min(1, edge / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function toBlob(canvas: HTMLCanvasElement, quality: number) {
  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, type, quality),
    );
  // Safari cannot write WebP and returns a large PNG instead.
  const webp = await encode("image/webp");
  const blob = webp?.type === "image/webp" ? webp : await encode("image/jpeg");
  return blob ?? undefined;
}

function averageColor(canvas: HTMLCanvasElement) {
  const pixel = document.createElement("canvas");
  pixel.width = pixel.height = 1;
  const context = pixel.getContext("2d")!;
  context.drawImage(canvas, 0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return `#${[red, green, blue].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

async function fromSource(source: Source, withPreview: boolean) {
  const thumb = draw(source, THUMB_EDGE);
  return {
    width: source.width,
    height: source.height,
    color: averageColor(thumb),
    thumb: await toBlob(thumb, 0.8),
    preview: withPreview
      ? await toBlob(draw(source, PREVIEW_EDGE), 0.86)
      : undefined,
  };
}

async function fromVideo(file: File): Promise<Previews> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  const when = (event: string) =>
    new Promise<void>((resolve, reject) => {
      video.addEventListener(event, () => resolve(), { once: true });
      video.addEventListener("error", () => reject(new Error("Unreadable")), {
        once: true,
      });
      setTimeout(() => reject(new Error("Timed out")), 10_000);
    });

  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const loaded = when("loadeddata");
    video.src = url;
    await loaded;
    if (!Number.isFinite(video.duration)) {
      // Browser recordings do not say how long they are until their end.
      const found = when("seeked");
      video.currentTime = Number.MAX_SAFE_INTEGER;
      await found.catch(() => {});
    }
    const duration = Number.isFinite(video.duration)
      ? video.duration
      : video.currentTime;
    const seeked = when("seeked");
    video.currentTime = Math.min(1, duration / 3);
    await seeked;
    const source = {
      image: video,
      width: video.videoWidth,
      height: video.videoHeight,
    };
    const still = await fromSource(source, false);
    const frames: Blob[] = [];
    for (let index = 0; duration > 2 && index < FRAMES; index += 1) {
      const moved = when("seeked");
      video.currentTime = ((index + 0.5) / FRAMES) * duration;
      // The video is still worth keeping when part of it cannot be read.
      if (!(await moved.then(() => true).catch(() => false))) break;
      const frame = await toBlob(draw(source, THUMB_EDGE), 0.8);
      if (frame) frames.push(frame);
    }
    return { ...still, duration, frames };
  } finally {
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

export async function makePreviews(file: File): Promise<Previews> {
  try {
    if (file.type.startsWith("video/")) return await fromVideo(file);
    const image = await createImageBitmap(file);
    try {
      // A still preview would stop a GIF from moving.
      return await fromSource(
        { image, width: image.width, height: image.height },
        file.type !== "image/gif",
      );
    } finally {
      image.close();
    }
  } catch {
    // This browser cannot show the file. It is still stored in full.
    return { width: 4, height: 3, color: "#8a857b" };
  }
}
