"use client";

import { setTileSize, TILE_SIZES, tileSize } from "@/lib/preferences";
import { useStore } from "@/lib/store";
import { Segments } from "./segments";

const NAMES = {
  small: "Small photos",
  medium: "Medium photos",
  large: "Large photos",
};
const SQUARES = { small: 3, medium: 2, large: 1 };

/** Draws the grid that the choice gives. */
function GridIcon({ across }: { across: number }) {
  const step = 18 / across;
  return (
    <svg viewBox="0 0 18 18" width={18} height={18} aria-hidden>
      {Array.from({ length: across * across }, (_, index) => (
        <rect
          key={index}
          x={(index % across) * step + 1}
          y={Math.floor(index / across) * step + 1}
          width={step - 2}
          height={step - 2}
          rx={1.5}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

export function TileSizeControl() {
  return (
    <Segments
      label="Photo size"
      value={useStore(tileSize)}
      onChange={setTileSize}
      options={TILE_SIZES.map((size) => ({
        value: size,
        label: NAMES[size],
        icon: <GridIcon across={SQUARES[size]} />,
      }))}
    />
  );
}
