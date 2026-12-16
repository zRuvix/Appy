"use client";

import { memo, useRef, useState } from "react";
import { Check, Heart, Play } from "reicon-react";
import { formatDateTime, formatDay, formatDuration } from "@/lib/format";
import type { Tile } from "@/lib/layout-rows";
import { fileUrl } from "@/lib/request";
import { BlurMark, blurredImage } from "./blurred";

const LONG_PRESS_MS = 420;
/** A finger that moves further than this is scrolling or swiping. */
const STILL = 8;

export const PhotoTile = memo(function PhotoTile({
  tile: { photo, left, top, width, height, firstOfDay },
  selected,
  selecting,
  sensitive,
  onOpen,
  onToggle,
}: {
  tile: Tile;
  selected: boolean;
  selecting: boolean;
  sensitive: boolean;
  onOpen: (id: string) => void;
  onToggle: (id: string, range: boolean) => void;
}) {
  const [ready, setReady] = useState(false);
  const press = useRef<ReturnType<typeof setTimeout>>(undefined);
  const longPressed = useRef(false);
  const pressedAt = useRef({ x: 0, y: 0 });

  const label = `${sensitive ? "Blurred " : ""}${photo.kind === "video" ? "Video" : "Photo"}, ${formatDateTime(photo.takenAt)}`;
  const cancelPress = () => clearTimeout(press.current);

  return (
    <div
      data-photo={photo.id}
      style={{
        width,
        height,
        translate: `${left}px ${top}px`,
        backgroundColor: photo.color,
      }}
      className="glide group absolute top-0 left-0 overflow-hidden rounded-tile"
    >
      <button
        type="button"
        aria-label={selecting ? `Select ${label}` : label}
        onClick={(event) => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          if (selecting) onToggle(photo.id, event.shiftKey);
          else onOpen(photo.id);
        }}
        onPointerDown={(event) => {
          longPressed.current = false;
          if (event.pointerType !== "touch") return;
          pressedAt.current = { x: event.clientX, y: event.clientY };
          press.current = setTimeout(() => {
            longPressed.current = true;
            navigator.vibrate?.(10);
            onToggle(photo.id, false);
          }, LONG_PRESS_MS);
        }}
        onPointerMove={(event) => {
          const { x, y } = pressedAt.current;
          if (Math.hypot(event.clientX - x, event.clientY - y) > STILL) {
            cancelPress();
          }
        }}
        onPointerUp={cancelPress}
        onPointerCancel={cancelPress}
        onPointerLeave={cancelPress}
        onContextMenu={(event) => {
          if (longPressed.current) event.preventDefault();
        }}
        className="absolute inset-0 -outline-offset-4 select-none [-webkit-touch-callout:none]"
      >
        {photo.hasThumb ? (
          <span
            className={`block size-full overflow-hidden transition-[scale] duration-200 ease-out ${selected ? "scale-88 rounded-tile" : ""}`}
          >
            <span
              className={`block size-full ${sensitive ? blurredImage : ""}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- private file */}
              <img
                src={fileUrl(photo.id, "thumb")}
                alt=""
                draggable={false}
                data-ready={ready}
                onLoad={() => setReady(true)}
                className="develop size-full object-cover"
              />
            </span>
            {sensitive && <BlurMark />}
          </span>
        ) : (
          <span className="block truncate p-3 text-left text-sm text-white">
            {photo.name}
          </span>
        )}
        {selected && (
          <span className="absolute inset-0 rounded-tile ring-4 ring-film ring-inset" />
        )}
      </button>

      {firstOfDay && !selecting && (
        <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-xs font-medium text-white">
          {formatDay(photo.takenAt)}
        </span>
      )}
      <span className="pointer-events-none absolute right-1.5 bottom-1.5 flex items-center gap-1 text-xs font-medium text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.8)]">
        {photo.favorite && <Heart size={16} weight="Filled" aria-hidden />}
        {photo.kind === "video" && (
          <>
            <Play size={14} weight="Filled" aria-hidden />
            {photo.duration !== undefined && formatDuration(photo.duration)}
          </>
        )}
      </span>

      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label={`Select ${label}`}
        onClick={(event) => onToggle(photo.id, event.shiftKey)}
        className={`absolute top-1.5 left-1.5 grid size-7 place-items-center rounded-md transition-opacity focus-visible:opacity-100 ${
          selected
            ? "bg-film text-ink"
            : "bg-black/50 text-white/80 hover:text-white"
        } ${
          selecting
            ? ""
            : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 pointer-coarse:hidden"
        }`}
      >
        <Check size={18} weight="Filled" aria-hidden />
      </button>
    </div>
  );
});
