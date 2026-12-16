"use client";

import { useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Play } from "reicon-react";
import { countItems } from "@/lib/format";
import { findMemories, type Memory } from "@/lib/memories";
import { fileUrl } from "@/lib/request";
import { useIsSensitive } from "@/lib/sensitive";
import type { Photo } from "@/lib/types";
import { BlurMark, blurredImage } from "./blurred";
import { useOpenPhoto } from "./gallery";
import { Viewer } from "./viewer";

const REST = [
  { rotate: 0, x: 0 },
  { rotate: 4, x: 5 },
  { rotate: -4, x: -5 },
];
const SPREAD = [
  { rotate: -2, x: 0, y: -4 },
  { rotate: 9, x: 16, y: 2 },
  { rotate: -9, x: -16, y: 2 },
];

function MemoryCard({
  memory: { years, photos },
  onOpen,
}: {
  memory: Memory;
  onOpen: (id: string) => void;
}) {
  const isSensitive = useIsSensitive();
  const covers = photos.filter((photo) => photo.hasThumb).slice(0, 3);
  return (
    <motion.button
      type="button"
      initial="rest"
      animate="rest"
      whileHover="spread"
      whileFocus="spread"
      whileTap={{ scale: 0.97 }}
      onClick={() => onOpen(photos[0].id)}
      className="flex shrink-0 snap-start items-center gap-6 rounded-panel bg-raised py-4 pr-6 pl-6 text-left"
    >
      <span className="relative block h-24 w-20">
        {covers
          .map((photo, index) => (
            <motion.span
              key={photo.id}
              variants={{ rest: REST[index], spread: SPREAD[index] }}
              transition={{ type: "spring", stiffness: 320, damping: 18 }}
              style={{ backgroundColor: photo.color }}
              className="absolute inset-0 overflow-hidden rounded-tile ring-2 ring-raised"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- private file */}
              <img
                src={fileUrl(photo.id, "thumb")}
                alt=""
                className={`size-full object-cover ${isSensitive(photo) ? blurredImage : ""}`}
              />
              {isSensitive(photo) && <BlurMark />}
            </motion.span>
          ))
          .reverse()}
      </span>
      <span>
        <span className="block text-lg font-bold">
          {years === 1 ? "1 year ago" : `${years} years ago`}
        </span>
        <span className="mt-1 flex items-center gap-1.5 text-sm text-muted">
          <Play size={14} weight="Filled" aria-hidden />
          {countItems(photos.length)}
        </span>
      </span>
    </motion.button>
  );
}

/** Photos from this week in earlier years. Each card plays as a slideshow. */
export function Memories({ photos }: { photos: Photo[] }) {
  const memories = useMemo(
    () => (photos.length > 0 ? findMemories(photos, new Date()) : []),
    [photos],
  );
  const { openId, open, move, close } = useOpenPhoto("memory");
  const opened = memories.find((memory) =>
    memory.photos.some((photo) => photo.id === openId),
  );

  if (memories.length === 0) return null;
  return (
    <section aria-labelledby="memories" className="mt-5">
      <h2 id="memories" className="mb-3 text-xl font-bold">
        This week in earlier years
      </h2>
      <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto max-md:[scrollbar-width:none] px-4 pb-2 md:-mx-6 md:scroll-px-6 md:px-6">
        {memories.map((memory) => (
          <MemoryCard key={memory.years} memory={memory} onOpen={open} />
        ))}
      </div>
      <AnimatePresence>
        {opened && (
          <Viewer
            photos={opened.photos}
            index={opened.photos.findIndex((photo) => photo.id === openId)}
            mode="library"
            autoPlay
            onMove={move}
            onClose={close}
          />
        )}
      </AnimatePresence>
    </section>
  );
}
