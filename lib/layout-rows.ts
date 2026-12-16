import { formatMonth } from "./format";
import type { TileSize } from "./preferences";
import type { Photo } from "./types";

export type Tile = {
  kind: "tile";
  key: string;
  left: number;
  top: number;
  width: number;
  height: number;
  photo: Photo;
  firstOfDay: boolean;
};
export type Block =
  | Tile
  | {
      kind: "month";
      key: string;
      top: number;
      height: number;
      title: string;
      ids: string[];
    };

/** Row heights to aim for, on phones and on wider screens. */
const TARGETS: Record<TileSize, [number, number]> = {
  small: [84, 136],
  medium: [124, 216],
  large: [230, 340],
};

const GAP = 6;
const MONTH_HEIGHT = 64;

const aspectOf = (photo: Photo) =>
  Math.min(2.4, Math.max(0.6, photo.width / photo.height));

/**
 * Places photos in rows that fill the width, split by month. Every position
 * is known up front, so only the blocks on screen need to be drawn.
 */
export function layoutRows(photos: Photo[], width: number, size: TileSize) {
  const blocks: Block[] = [];
  if (width === 0) return { blocks, height: 0 };

  const target = TARGETS[size][width < 640 ? 0 : 1];
  let top = 0;
  let row: Photo[] = [];
  let previousDay = "";

  function finishRow(full: boolean) {
    if (row.length === 0) return;
    const aspects = row.reduce((sum, photo) => sum + aspectOf(photo), 0);
    const filled = (width - GAP * (row.length - 1)) / aspects;
    const height = full ? filled : Math.min(filled, target);
    let left = 0;
    for (const photo of row) {
      const day = photo.takenAt.slice(0, 10);
      const tileWidth = aspectOf(photo) * height;
      blocks.push({
        kind: "tile",
        key: photo.id,
        left,
        top,
        width: tileWidth,
        height,
        photo,
        firstOfDay: day !== previousDay,
      });
      previousDay = day;
      left += tileWidth + GAP;
    }
    top += height + GAP;
    row = [];
  }

  let month: Extract<Block, { kind: "month" }> | undefined;
  for (const photo of photos) {
    const key = photo.takenAt.slice(0, 7);
    if (month?.key !== key) {
      finishRow(false);
      month = {
        kind: "month",
        key,
        top,
        height: MONTH_HEIGHT,
        title: formatMonth(photo.takenAt),
        ids: [],
      };
      blocks.push(month);
      top += MONTH_HEIGHT;
    }
    month.ids.push(photo.id);
    row.push(photo);
    const aspects = row.reduce((sum, item) => sum + aspectOf(item), 0);
    if (aspects * target + GAP * (row.length - 1) >= width) finishRow(true);
  }
  finishRow(false);
  return { blocks, height: top };
}
