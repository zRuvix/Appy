/** Colours to search by, matched against each photo's average colour. */

type Hsl = { h: number; s: number; l: number };

/** "#12abef" as hue in degrees, and saturation and lightness from 0 to 1. */
export function toHsl(hex: string): Hsl {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h =
    max === r
      ? ((g - b) / d + 6) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

export type ColorName =
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "teal"
  | "blue"
  | "purple"
  | "pink"
  | "white"
  | "black";

export const COLORS: {
  name: ColorName;
  label: string;
  swatch: string;
  hue?: number;
}[] = [
  { name: "red", label: "Red", swatch: "#d9483b", hue: 5 },
  { name: "orange", label: "Orange", swatch: "#e8892c", hue: 30 },
  { name: "yellow", label: "Yellow", swatch: "#e9c63b", hue: 52 },
  { name: "green", label: "Green", swatch: "#5aa64a", hue: 110 },
  { name: "teal", label: "Teal", swatch: "#2fa39a", hue: 175 },
  { name: "blue", label: "Blue", swatch: "#3b7fd9", hue: 215 },
  { name: "purple", label: "Purple", swatch: "#8a5bd0", hue: 270 },
  { name: "pink", label: "Pink", swatch: "#de6aa8", hue: 325 },
  { name: "white", label: "Bright", swatch: "#f2efe8" },
  { name: "black", label: "Dark", swatch: "#1c1b19" },
];

const hueDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/**
 * Whether a photo's average colour reads as this colour. Each colour goes
 * to the nearest hue only, so yellow never counts as orange too. Averages
 * are muted, so a little saturation is enough.
 */
export function looksLike(hex: string, name: ColorName) {
  const { h, s, l } = toHsl(hex);
  if (name === "white") return l > 0.72;
  if (name === "black") return l < 0.16;
  if (l < 0.1 || l > 0.92) return false;
  const chroma = s * (1 - Math.abs(2 * l - 1));
  if (chroma < 0.06) return false;
  let nearest: ColorName | undefined;
  let distance = Infinity;
  for (const color of COLORS) {
    if (color.hue === undefined) continue;
    const d = hueDistance(h, color.hue);
    if (d < distance) [nearest, distance] = [color.name, d];
  }
  return nearest === name && distance <= 40;
}
