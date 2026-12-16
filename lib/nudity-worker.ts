/*
 * Looks for nudity in pictures, away from the page so it stays smooth. The
 * models are served by this app, and pictures never leave the browser.
 *
 * The quick model is small and looks at everything. It finds nearly all
 * nudity, but also suspects many dressed people. The careful model is large
 * and slow, tells revealing from nude, and only looks at what is suspicious.
 */
import type * as Ort from "onnxruntime-web/wasm";
import { shrink, type Scale } from "./resample";

export type NudityRequest =
  | { id: number; kind: "quick"; images: Blob[] }
  | { id: number; kind: "careful"; image: Blob };
export type NudityReply =
  /** `worst` is the place of the picture with the highest score. */
  | { id: number; score: number; worst: number }
  /** "image" means only this picture is unreadable. */
  | { id: number; failed: "image" | "setup"; message: string };

type Model = { ort: typeof Ort; session: Ort.InferenceSession };

const folder = `${self.location.origin}/nudity-model/`;

async function loadQuick(): Promise<Model> {
  const ort = await import("onnxruntime-web/wasm");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: `${folder}ort-wasm-simd-threaded.wasm` };
  const session = await ort.InferenceSession.create(
    `${folder}marqo-nsfw-384.onnx`,
    { executionProviders: ["wasm"] },
  );
  return { ort, session };
}

async function loadCareful(): Promise<Model> {
  const file = `${folder}freepik-nsfw-q4.onnx`;
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } })
    .gpu;
  if (await gpu?.requestAdapter().catch(() => null)) {
    try {
      // About ten times as fast on the graphics card.
      const ort =
        (await import("onnxruntime-web/webgpu")) as unknown as typeof Ort;
      ort.env.logLevel = "error";
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = {
        wasm: `${folder}ort-wasm-simd-threaded.asyncify.wasm`,
      };
      const session = await ort.InferenceSession.create(file, {
        executionProviders: ["webgpu"],
        logSeverityLevel: 3,
      });
      return { ort, session };
    } catch (error) {
      console.warn("Nudity detection runs without the graphics card.", error);
    }
  }
  const { ort } = await quick();
  const session = await ort.InferenceSession.create(file, {
    executionProviders: ["wasm"],
  });
  return { ort, session };
}

/** Loads once, and tries again after a failure. */
function once(load: () => Promise<Model>) {
  let loading: Promise<Model> | undefined;
  return () =>
    (loading ??= load().catch((error) => {
      loading = undefined;
      throw error;
    }));
}
const quick = once(loadQuick);
const careful = once(loadCareful);

const QUICK_EDGE = 384;
const QUICK_SCALE: Scale = {
  mean: [0.5, 0.5, 0.5],
  deviation: [0.5, 0.5, 0.5],
};
const CAREFUL_EDGE = 448;
const CAREFUL_SCALE: Scale = {
  mean: [0.48145466, 0.4578275, 0.40821073],
  deviation: [0.26862954, 0.26130258, 0.27577711],
};
/** Longer pictures are also checked at both ends, so nothing is cut off. */
const NEARLY_SQUARE = 1.15;

async function readPixels(image: Blob) {
  const bitmap = await createImageBitmap(image);
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext("2d", {
    willReadFrequently: true,
  })!;
  // Transparent parts count as white, not black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return context;
}

async function run(
  { ort, session }: Model,
  pixels: ImageData,
  edge: number,
  scale: Scale,
) {
  const { logits } = await session.run({
    pixel_values: new ort.Tensor("float32", shrink(pixels, edge, scale), [
      1,
      3,
      edge,
      edge,
    ]),
  });
  const values = [...(logits.data as Float32Array)];
  const highest = Math.max(...values);
  const parts = values.map((value) => Math.exp(value - highest));
  const sum = parts.reduce((total, part) => total + part, 0);
  return parts.map((part) => part / sum);
}

async function quickScore(model: Model, image: Blob) {
  const context = await readPixels(image);
  const { width, height } = context.canvas;
  const side = Math.min(width, height);
  const spare = Math.max(width, height) - side;
  const starts =
    (side + spare) / side < NEARLY_SQUARE
      ? [Math.floor(spare / 2)]
      : [0, Math.floor(spare / 2), spare];
  let highest = 0;
  for (const start of starts) {
    const pixels =
      width > height
        ? context.getImageData(start, 0, side, side)
        : context.getImageData(0, start, side, side);
    const [nudity] = await run(model, pixels, QUICK_EDGE, QUICK_SCALE);
    highest = Math.max(highest, nudity);
  }
  return highest;
}

/**
 * The careful model has four grades. The score reaches 0.5 when a picture is
 * surely revealing, and 1 when it surely shows nudity.
 */
async function carefulScore(model: Model, image: Blob) {
  const context = await readPixels(image);
  const { width, height } = context.canvas;
  const [, , medium, high] = await run(
    model,
    context.getImageData(0, 0, width, height),
    CAREFUL_EDGE,
    CAREFUL_SCALE,
  );
  return medium / 2 + high;
}

async function answer(request: NudityRequest): Promise<NudityReply> {
  const { id } = request;
  const fail = (failed: "image" | "setup", error: unknown) => ({
    id,
    failed,
    message: String(error),
  });
  let model: Model;
  try {
    model = await (request.kind === "quick" ? quick() : careful());
  } catch (error) {
    return fail("setup", error);
  }
  try {
    if (request.kind === "careful") {
      return { id, score: await carefulScore(model, request.image), worst: 0 };
    }
    const scores: number[] = [];
    for (const image of request.images) {
      scores.push(await quickScore(model, image));
    }
    const score = Math.max(...scores);
    return { id, score, worst: scores.indexOf(score) };
  } catch (error) {
    return fail("image", error);
  }
}

// One picture at a time. Quick checks go first, because uploads wait for them.
const queue: NudityRequest[] = [];
let working = false;
self.onmessage = async ({ data }: MessageEvent<NudityRequest>) => {
  queue.push(data);
  if (working) return;
  working = true;
  while (queue.length > 0) {
    const next = Math.max(
      0,
      queue.findIndex((item) => item.kind === "quick"),
    );
    self.postMessage(await answer(queue.splice(next, 1)[0]));
  }
  working = false;
};
