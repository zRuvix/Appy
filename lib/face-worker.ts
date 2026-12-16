/*
 * Finds faces in one photo at a time, away from the page so it stays smooth.
 * The models are served by this app. Photos never leave the browser.
 */
import * as faceapi from "@vladmandic/face-api";

/** Without a photo, the worker only gets ready for the first one. */
export type WorkerRequest = { id: number; photo?: Blob };
export type FoundFace = {
  box: [number, number, number, number];
  descriptor: Float32Array;
};
export type WorkerReply =
  | { id: number; faces: FoundFace[] }
  /** "photo" means only this photo is unreadable. "setup" stops the scan. */
  | { id: number; failed: "photo" | "setup"; message: string };

const EDGE = 1280;
const MIN_CONFIDENCE = 0.6;
const MIN_FACE_PIXELS = 36;

type TensorInput = faceapi.tf.Tensor3D;

async function load() {
  // The library looks for a page. A worker has none, so it gets stand-ins.
  const { env, nets, tf } = faceapi;
  const nothing = class {};
  env.setEnv({
    Canvas: OffscreenCanvas,
    CanvasRenderingContext2D: OffscreenCanvasRenderingContext2D,
    Image: nothing,
    ImageData,
    Video: nothing,
    createCanvasElement: () => new OffscreenCanvas(1, 1),
    createImageElement: () => new nothing(),
    createVideoElement: () => new nothing(),
    fetch: self.fetch.bind(self),
    readFile: () => Promise.reject(new Error("No files in a worker.")),
  } as unknown as Parameters<typeof env.setEnv>[0]);

  const api = tf as unknown as {
    setBackend(name: string): Promise<boolean>;
    ready(): Promise<void>;
  };
  if (!(await api.setBackend("webgl").catch(() => false))) {
    await api.setBackend("cpu");
  }
  await api.ready();
  const models = `${self.location.origin}/face-models`;
  await nets.ssdMobilenetv1.loadFromUri(models);
  await nets.faceLandmark68Net.loadFromUri(models);
  await nets.faceRecognitionNet.loadFromUri(models);
}

async function readPixels(photo: Blob) {
  const bitmap = await createImageBitmap(photo);
  const scale = Math.min(1, EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const context = new OffscreenCanvas(width, height).getContext("2d")!;
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return context.getImageData(0, 0, width, height);
}

const within = (value: number) => Math.min(1, Math.max(0, value));

async function findFaces(pixels: ImageData): Promise<FoundFace[]> {
  const { tf } = faceapi;
  const input = (
    tf as unknown as {
      browser: { fromPixels(data: ImageData): TensorInput };
    }
  ).browser.fromPixels(pixels);
  try {
    const results = await faceapi
      .detectAllFaces(
        input as unknown as faceapi.TNetInput,
        new faceapi.SsdMobilenetv1Options({ minConfidence: MIN_CONFIDENCE }),
      )
      .withFaceLandmarks()
      .withFaceDescriptors();
    return results
      .filter(
        ({ detection: { box } }) =>
          Math.min(box.width, box.height) >= MIN_FACE_PIXELS,
      )
      .map(({ detection: { box }, descriptor }) => {
        const left = within(box.x / pixels.width);
        const top = within(box.y / pixels.height);
        return {
          box: [
            left,
            top,
            within((box.x + box.width) / pixels.width) - left,
            within((box.y + box.height) / pixels.height) - top,
          ],
          descriptor,
        };
      });
  } finally {
    (input as unknown as { dispose(): void }).dispose();
  }
}

let loaded: Promise<void> | undefined;

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const reply = (message: WorkerReply) => self.postMessage(message);
  const fail = (failed: "photo" | "setup", error: unknown) =>
    reply({ id: data.id, failed, message: String(error) });

  try {
    await (loaded ??= load());
  } catch (error) {
    loaded = undefined;
    return fail("setup", error);
  }
  if (!data.photo) {
    // An empty picture makes the graphics card compile what it needs.
    await findFaces(new ImageData(EDGE, 960)).catch(() => {});
    return;
  }
  let pixels: ImageData;
  try {
    pixels = await readPixels(data.photo);
  } catch (error) {
    return fail("photo", error);
  }
  try {
    reply({ id: data.id, faces: await findFaces(pixels) });
  } catch (error) {
    fail("setup", error);
  }
};
