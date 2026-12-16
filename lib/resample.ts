/*
 * Shrinks a picture the way the detection models saw pictures in training:
 * bicubic, averaging over everything that is left out. The result matches
 * Python's Pillow to the last digit.
 */

function cubic(distance: number) {
  const x = Math.abs(distance);
  if (x < 1) return (1.5 * x - 2.5) * x * x + 1;
  if (x < 2) return ((-0.5 * x + 2.5) * x - 4) * x + 2;
  return 0;
}

/** For each output pixel, the first input pixel and the share of each one. */
function shares(from: number, to: number) {
  const scale = from / to;
  const stretch = Math.max(1, scale);
  const reach = 2 * stretch;
  return Array.from({ length: to }, (_, index) => {
    const center = (index + 0.5) * scale;
    const first = Math.max(0, Math.round(center - reach));
    const end = Math.min(from, Math.round(center + reach));
    const weights = Array.from({ length: end - first }, (_, i) =>
      cubic((first + i + 0.5 - center) / stretch),
    );
    const sum = weights.reduce((total, weight) => total + weight, 0);
    return { first, weights: weights.map((weight) => weight / sum) };
  });
}

/** Red, green and blue, as the model expects them. */
export type Scale = { mean: number[]; deviation: number[] };

/** Takes RGBA pixels, and returns a square, one colour after another. */
export function shrink(
  { data, width, height }: Pick<ImageData, "data" | "width" | "height">,
  edge: number,
  { mean, deviation }: Scale,
): Float32Array {
  const across = shares(width, edge);
  const down = shares(height, edge);
  const round = (value: number) =>
    Math.min(255, Math.max(0, Math.round(value)));
  const output = new Float32Array(edge * edge * 3);
  const narrow = new Float32Array(height * edge);

  for (let color = 0; color < 3; color += 1) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < edge; x += 1) {
        const { first, weights } = across[x];
        let sum = 0;
        for (let i = 0; i < weights.length; i += 1) {
          sum += data[(y * width + first + i) * 4 + color] * weights[i];
        }
        narrow[y * edge + x] = round(sum);
      }
    }
    for (let y = 0; y < edge; y += 1) {
      const { first, weights } = down[y];
      for (let x = 0; x < edge; x += 1) {
        let sum = 0;
        for (let i = 0; i < weights.length; i += 1) {
          sum += narrow[(first + i) * edge + x] * weights[i];
        }
        output[(color * edge + y) * edge + x] =
          (round(sum) / 255 - mean[color]) / deviation[color];
      }
    }
  }
  return output;
}
