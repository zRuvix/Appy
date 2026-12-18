"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "reicon-react";
import { blurredImage } from "@/components/blurred";
import { useOpenPhoto } from "@/components/gallery";
import { EmptyState, PageHeader } from "@/components/page-parts";
import { Viewer } from "@/components/viewer";
import { COLORS, looksLike } from "@/lib/colors";
import { countItems } from "@/lib/format";
import { inPhotos, library } from "@/lib/library-store";
import { fileUrl } from "@/lib/request";
import { useIsSensitive } from "@/lib/sensitive";
import { useStore } from "@/lib/store";
import type { Photo } from "@/lib/types";

const MONTHS = Array.from({ length: 12 }, (_, month) =>
  new Date(2000, month, 1).toLocaleDateString("en", { month: "long" }),
);
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const pad = (value: number) => String(value).padStart(2, "0");
const dayKey = (year: number, month: number, day: number) =>
  `${year}-${pad(month + 1)}-${pad(day)}`;

/** Up to three colours spread over the day, so busy days look striped. */
function paint(photos: Photo[]) {
  if (photos.length === 1) return photos[0].color;
  const picks = [0, 0.5, 1].map(
    (share) => photos[Math.round(share * (photos.length - 1))].color,
  );
  return `linear-gradient(135deg, ${[...new Set(picks)].join(", ")})`;
}

function Day({
  date,
  order,
  photos,
  today,
  hovered,
  onHover,
  onOpen,
}: {
  date: string;
  order: number;
  photos: Photo[] | undefined;
  today: boolean;
  hovered: boolean;
  onHover: (date: string | null) => void;
  onOpen: (id: string) => void;
}) {
  const isSensitive = useIsSensitive();
  const style = { animationDelay: `${order * 4}ms` };
  const ring = today
    ? "ring-2 ring-film ring-offset-2 ring-offset-background"
    : "";
  if (!photos) {
    return (
      <span
        style={style}
        className={`bloom aspect-square rounded-[4px] bg-foreground/7 ${ring}`}
      />
    );
  }
  const first = photos[0];
  const label = new Date(`${date}T12:00:00`).toLocaleDateString("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  return (
    <button
      type="button"
      aria-label={`${label}, ${countItems(photos.length)}`}
      onClick={() => onOpen(first.id)}
      onPointerEnter={() => onHover(date)}
      onPointerLeave={() => onHover(null)}
      onFocus={() => onHover(date)}
      onBlur={() => onHover(null)}
      style={{ ...style, background: paint(photos) }}
      className={`bloom relative aspect-square rounded-[4px] transition-transform duration-200 hover:z-10 hover:scale-150 focus-visible:z-10 focus-visible:scale-150 ${ring}`}
    >
      <AnimatePresence>
        {hovered && (
          <motion.span
            initial={{ opacity: 0, y: 6, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.8 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            className="pointer-events-none absolute bottom-[calc(100%+6px)] left-1/2 z-20 w-28 origin-bottom -translate-x-1/2 scale-[0.67] rounded-control bg-foreground p-1.5 text-left text-background shadow-xl"
          >
            {first.hasThumb && (
              <span
                style={{ backgroundColor: first.color }}
                className="block aspect-square overflow-hidden rounded-md"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- private file */}
                <img
                  src={fileUrl(first.id, "thumb")}
                  alt=""
                  className={`size-full object-cover ${isSensitive(first) ? blurredImage : ""}`}
                />
              </span>
            )}
            <span className="mt-1 block truncate px-0.5 text-xs font-semibold">
              {label.split(",")[1]?.trim() ?? label}
            </span>
            <span className="block px-0.5 text-xs opacity-70">
              {countItems(photos.length)}
            </span>
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

export default function YearPage() {
  const { photos: everything, folders, status } = useStore(library);
  const photos = useMemo(
    () =>
      everything.filter(
        (photo) => !photo.trashedAt && inPhotos(folders)(photo),
      ),
    [everything, folders],
  );
  const years = useMemo(
    () =>
      [...new Set(photos.map((photo) => Number(photo.takenAt.slice(0, 4))))]
        .filter(Number.isFinite)
        .sort((a, b) => b - a),
    [photos],
  );
  const [chosen, setChosen] = useState<number | null>(null);
  const year = chosen ?? years[0] ?? new Date().getFullYear();
  const [hovered, setHovered] = useState<string | null>(null);

  // Photos by day, oldest first, as a day is lived.
  const byDay = useMemo(() => {
    const map = new Map<string, Photo[]>();
    for (const photo of photos) {
      if (!photo.takenAt.startsWith(String(year))) continue;
      const day = photo.takenAt.slice(0, 10);
      const list = map.get(day);
      if (list) list.unshift(photo);
      else map.set(day, [photo]);
    }
    return map;
  }, [photos, year]);

  const inYear = useMemo(() => [...byDay.values()].flat(), [byDay]);
  const ribbon = useMemo(() => {
    const days = [...byDay.keys()].sort();
    if (days.length === 0) return undefined;
    if (days.length === 1) return byDay.get(days[0])![0].color;
    return `linear-gradient(90deg, ${days.map((day) => byDay.get(day)![0].color).join(", ")})`;
  }, [byDay]);
  const mostly = useMemo(() => {
    let best: (typeof COLORS)[number] | undefined;
    let most = 0;
    for (const color of COLORS) {
      const count = inYear.filter((photo) =>
        looksLike(photo.color, color.name),
      ).length;
      if (count > most) [best, most] = [color, count];
    }
    return best;
  }, [inYear]);

  const { openId, open, move, close } = useOpenPhoto("photo");
  const openDay = [...byDay.values()].find((list) =>
    list.some((photo) => photo.id === openId),
  );

  const now = new Date();
  const today = dayKey(now.getFullYear(), now.getMonth(), now.getDate());
  const at = years.indexOf(year);
  const older = years[at + 1];
  const newer = at > 0 ? years[at - 1] : undefined;
  const stepButton =
    "grid size-11 place-items-center rounded-control transition-[background-color,scale] hover:bg-raised active:scale-90 disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <>
      <PageHeader title="Year in colour">
        {years.length > 0 && (
          <div className="-mr-2 flex items-center">
            <button
              type="button"
              aria-label="Earlier year"
              disabled={older === undefined}
              onClick={() => setChosen(older ?? null)}
              className={stepButton}
            >
              <ChevronLeft size={22} weight="Filled" aria-hidden />
            </button>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={year}
                initial={{ y: -14, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 14, opacity: 0 }}
                className="w-16 text-center text-xl font-bold tabular-nums"
              >
                {year}
              </motion.span>
            </AnimatePresence>
            <button
              type="button"
              aria-label="Later year"
              disabled={newer === undefined}
              onClick={() => setChosen(newer ?? null)}
              className={stepButton}
            >
              <ChevronRight size={22} weight="Filled" aria-hidden />
            </button>
          </div>
        )}
      </PageHeader>

      {status === "ready" && photos.length === 0 && (
        <EmptyState
          title="No colours yet"
          text="Upload photos, and each day you took some fills in with their colours."
          uploadHref="/upload"
        />
      )}

      {years.length > 0 && (
        <div key={year}>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
            <span>
              {byDay.size} {byDay.size === 1 ? "day" : "days"} with photos,{" "}
              {countItems(inYear.length)}
            </span>
            {mostly && (
              <span className="flex items-center gap-2">
                <span
                  style={{ backgroundColor: mostly.swatch }}
                  className="size-4 rounded-sm ring-1 ring-foreground/15"
                />
                Mostly {mostly.label.toLowerCase()}
              </span>
            )}
          </div>
          {ribbon && (
            <div
              aria-hidden
              style={{ background: ribbon }}
              className="ribbon mt-3 h-3 rounded-sm"
            />
          )}

          <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">
            {MONTHS.map((name, month) => {
              const offset = (new Date(year, month, 1).getDay() + 6) % 7;
              const length = new Date(year, month + 1, 0).getDate();
              const before = Math.round(
                (new Date(year, month, 1).getTime() -
                  new Date(year, 0, 1).getTime()) /
                  86_400_000,
              );
              return (
                <section key={name} aria-label={`${name} ${year}`}>
                  <h2 className="mb-2 font-bold">{name}</h2>
                  <div className="grid grid-cols-7 gap-1">
                    {WEEKDAYS.map((weekday, index) => (
                      <span
                        key={index}
                        aria-hidden
                        className="text-center text-[10px] text-muted"
                      >
                        {weekday}
                      </span>
                    ))}
                    {Array.from({ length: offset }, (_, index) => (
                      <span key={`blank-${index}`} />
                    ))}
                    {Array.from({ length }, (_, index) => {
                      const date = dayKey(year, month, index + 1);
                      return (
                        <Day
                          key={date}
                          date={date}
                          order={before + index}
                          photos={byDay.get(date)}
                          today={date === today}
                          hovered={hovered === date}
                          onHover={setHovered}
                          onOpen={open}
                        />
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      <AnimatePresence>
        {openDay && (
          <Viewer
            photos={openDay}
            index={openDay.findIndex((photo) => photo.id === openId)}
            mode="library"
            onMove={move}
            onClose={close}
          />
        )}
      </AnimatePresence>
    </>
  );
}
