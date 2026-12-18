"use client";

import { usePathname, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence } from "framer-motion";
import { layoutRows, type Block } from "@/lib/layout-rows";
import { library, loadLibrary } from "@/lib/library-store";
import { prefersCalm, tileSize } from "@/lib/preferences";
import { useIsSensitive } from "@/lib/sensitive";
import { useStore } from "@/lib/store";
import type { Photo } from "@/lib/types";
import { quietButton } from "./modal";
import { centered } from "./page-parts";
import { PhotoTile } from "./photo-tile";
import { SelectionBar } from "./selection-bar";
import { Viewer } from "./viewer";

const OVERSCAN = 700;
const SCROLL_STEP = 300;

/** The part of the list near the screen, updated every few hundred pixels. */
function useVisibleRange(ref: React.RefObject<HTMLDivElement | null>) {
  const [view, setView] = useState({ width: 0, from: 0, to: 0 });
  const scrolledTo = useRef(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const scrolled = -element.getBoundingClientRect().top;
      scrolledTo.current = scrolled;
      const step = Math.floor(scrolled / SCROLL_STEP) * SCROLL_STEP;
      const next = {
        width: element.clientWidth,
        from: step - OVERSCAN,
        to: step + SCROLL_STEP + window.innerHeight + OVERSCAN,
      };
      setView((old) =>
        old.width === next.width && old.from === next.from && old.to === next.to
          ? old
          : next,
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [ref]);
  return { ...view, scrolledTo };
}

const GLIDE = { duration: 440, easing: "cubic-bezier(0.3, 0.95, 0.25, 1)" };

/**
 * Keeps the same photos on screen when the width or the tile size changes.
 * The page scrolls to their new place at once. The grid starts out shifted by
 * the same distance and glides back, so nothing appears to jump.
 */
function useSteadyScroll(
  grid: React.RefObject<HTMLDivElement | null>,
  scrolledTo: React.RefObject<number>,
  photos: Photo[],
  blocks: Block[],
) {
  const before = useRef({ photos, blocks });
  useLayoutEffect(() => {
    const old = before.current;
    before.current = { photos, blocks };
    const scrolled = scrolledTo.current;
    if (old.photos !== photos || old.blocks === blocks || scrolled <= 0) return;
    const anchor = old.blocks.find(
      (block) => block.kind === "tile" && block.top + block.height > scrolled,
    );
    const moved = blocks.find((block) => block.key === anchor?.key);
    if (!anchor || !moved || !grid.current) return;

    const top = grid.current.parentElement!.getBoundingClientRect().top;
    const part = (scrolled - anchor.top) / anchor.height;
    window.scrollBy(0, top + moved.top + part * moved.height);
    const shift =
      -grid.current.parentElement!.getBoundingClientRect().top - scrolled;
    if (prefersCalm()) return;
    grid.current.animate(
      [{ transform: `translateY(${shift}px)` }, { transform: "none" }],
      GLIDE,
    );
  }, [grid, scrolledTo, photos, blocks]);
}

/** The current address with one part of its query set, or taken out. */
function addressWith(param: string, value: string | null) {
  const query = new URLSearchParams(window.location.search);
  if (value === null) query.delete(param);
  else query.set(param, value);
  return query.size > 0 ? `?${query}` : window.location.pathname;
}

/** The open photo lives in the address, so the back button closes it. */
export function useOpenPhoto(param: string) {
  const pathname = usePathname();
  const [ownPathname] = useState(pathname);
  const value = useSearchParams().get(param);
  const openId = pathname === ownPathname ? value : null;
  const pushed = useRef(false);
  const open = useCallback(
    (id: string) => {
      pushed.current = true;
      window.history.pushState(null, "", addressWith(param, id));
    },
    [param],
  );
  const move = useCallback(
    (id: string) =>
      window.history.replaceState(null, "", addressWith(param, id)),
    [param],
  );
  const close = useCallback(() => {
    if (pushed.current) window.history.back();
    else window.history.replaceState(null, "", addressWith(param, null));
    pushed.current = false;
  }, [param]);
  return { openId, open, move, close };
}

function useSelection(photos: Photo[]) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const lastPicked = useRef<string | null>(null);

  // Photos can leave this list while selected, so count only the ones left.
  const selected = useMemo(
    () => photos.filter((photo) => picked.has(photo.id)),
    [photos, picked],
  );
  const clear = useCallback(() => setPicked(new Set()), []);

  const toggle = useCallback(
    (id: string, range: boolean) => {
      const previous = lastPicked.current;
      lastPicked.current = id;
      setPicked((current) => {
        const next = new Set(current);
        const ends = [previous, id].map((end) =>
          photos.findIndex((photo) => photo.id === end),
        );
        if (range && !ends.includes(-1)) {
          photos
            .slice(Math.min(...ends), Math.max(...ends) + 1)
            .forEach((photo) => next.add(photo.id));
        } else if (!next.delete(id)) next.add(id);
        return next;
      });
    },
    [photos],
  );

  const toggleAll = useCallback((ids: string[]) => {
    setPicked((current) => {
      const next = new Set(current);
      const all = ids.every((id) => next.has(id));
      ids.forEach((id) => (all ? next.delete(id) : next.add(id)));
      return next;
    });
  }, []);

  const selecting = selected.length > 0;
  useEffect(() => {
    if (!selecting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        clear();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecting, clear]);

  return { picked, selected, selecting, toggle, toggleAll, clear };
}

export type GalleryMode =
  | "library"
  | "album"
  | "folder"
  | "person"
  | "trash"
  | "hidden";

export function Gallery({
  photos,
  mode = "library",
  albumId,
  folderId,
  onRemove,
  empty,
}: {
  photos: Photo[];
  mode?: GalleryMode;
  albumId?: string;
  folderId?: string;
  /** Takes photos out of this person. */
  onRemove?: (ids: string[]) => void;
  empty: React.ReactNode;
}) {
  const { status, error } = useStore(library);
  const container = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const { width, from, to, scrolledTo } = useVisibleRange(container);
  const size = useStore(tileSize);
  const isSensitive = useIsSensitive();
  const { blocks, height } = useMemo(
    () => layoutRows(photos, width, size),
    [photos, width, size],
  );
  useSteadyScroll(grid, scrolledTo, photos, blocks);
  const { picked, selected, selecting, toggle, toggleAll, clear } =
    useSelection(photos);

  const { openId, open, move, close } = useOpenPhoto("photo");
  const openIndex = photos.findIndex((photo) => photo.id === openId);

  return (
    <>
      {status === "failed" && (
        <div className={centered}>
          <p className="mb-4 max-w-prose text-lg">{error}</p>
          <button
            type="button"
            onClick={() => void loadLibrary()}
            className={quietButton}
          >
            Try again
          </button>
        </div>
      )}
      {status === "ready" && photos.length === 0 && empty}

      <div ref={container} style={{ height }}>
        <div ref={grid} className="relative">
          {blocks
            .filter(
              (block) => block.top + block.height > from && block.top < to,
            )
            .map((block) =>
              block.kind === "month" ? (
                <div
                  key={block.key}
                  style={{
                    translate: `0 ${block.top}px`,
                    height: block.height,
                  }}
                  className="glide group absolute inset-x-0 top-0 flex items-end gap-2 pb-3"
                >
                  <h2 className="text-xl font-bold">{block.title}</h2>
                  <button
                    type="button"
                    onClick={() => toggleAll(block.ids)}
                    className={`rounded-md px-2 py-1 text-sm text-muted hover:bg-raised hover:text-foreground ${
                      selecting
                        ? ""
                        : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden"
                    }`}
                  >
                    {block.ids.every((id) => picked.has(id))
                      ? "Deselect all"
                      : "Select all"}
                  </button>
                </div>
              ) : (
                <PhotoTile
                  key={block.key}
                  tile={block}
                  selected={picked.has(block.key)}
                  selecting={selecting}
                  sensitive={isSensitive(block.photo)}
                  onOpen={open}
                  onToggle={toggle}
                />
              ),
            )}
        </div>
      </div>

      <AnimatePresence>
        {selecting && (
          <SelectionBar
            selected={selected}
            mode={mode}
            albumId={albumId}
            folderId={folderId}
            onRemove={onRemove}
            onClear={clear}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {openIndex !== -1 && (
          <Viewer
            photos={photos}
            index={openIndex}
            mode={mode}
            onMove={move}
            onClose={close}
          />
        )}
      </AnimatePresence>
    </>
  );
}
