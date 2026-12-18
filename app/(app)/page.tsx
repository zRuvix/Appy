"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Search } from "reicon-react";
import { Gallery } from "@/components/gallery";
import { Memories } from "@/components/memories";
import { EmptyState, PageHeader } from "@/components/page-parts";
import { FiltersButton, FiltersPanel } from "@/components/search-filters";
import { Segments } from "@/components/segments";
import { TileSizeControl } from "@/components/tile-size-control";
import { useNamesByPhoto, usePeople } from "@/lib/faces-store";
import { COLORS, looksLike } from "@/lib/colors";
import { formatMonth } from "@/lib/format";
import { inPhotos, library } from "@/lib/library-store";
import {
  camerasIn,
  countFilters,
  NO_FILTERS,
  passes,
  type Filters,
} from "@/lib/search";
import { useStore } from "@/lib/store";
import type { Photo } from "@/lib/types";

type Kind = "all" | Photo["kind"];

const KINDS: { value: Kind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "image", label: "Photos" },
  { value: "video", label: "Videos" },
];

function matches(photo: Photo, people: string, words: string[]) {
  const text = [
    photo.name,
    photo.caption,
    people,
    photo.kind,
    photo.details.camera,
    photo.details.lens,
    formatMonth(photo.takenAt),
    ...COLORS.filter((color) => looksLike(photo.color, color.name)).map(
      (color) => `${color.name} ${color.label}`,
    ),
  ]
    .join(" ")
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

export default function PhotosPage() {
  const { photos: everything, folders, settings } = useStore(library);
  // Photos in folders live only there, unless the folder shows them here.
  const photos = useMemo(
    () => everything.filter(inPhotos(folders)),
    [everything, folders],
  );
  const names = useNamesByPhoto();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [filtering, setFiltering] = useState(false);
  const query = useDeferredValue(search.trim().toLowerCase());
  const everyone = usePeople();
  const people = useMemo(
    () => everyone.filter(({ person }) => !person.hidden),
    [everyone],
  );
  const cameras = useMemo(() => camerasIn(photos), [photos]);
  const photosOf = useMemo(
    () =>
      new Map(
        people.map(({ person, photos }) => [
          person.id,
          new Set(photos.map((photo) => photo.id)),
        ]),
      ),
    [people],
  );
  const filtered = countFilters(filters) > 0;

  const shown = useMemo(() => {
    const words = query.split(/\s+/).filter(Boolean);
    return photos.filter(
      (photo) =>
        !photo.trashedAt &&
        (kind === "all" || photo.kind === kind) &&
        (!filtered || passes(photo, filters, photosOf)) &&
        (words.length === 0 ||
          matches(photo, names.get(photo.id) ?? "", words)),
    );
  }, [photos, query, kind, names, filters, filtered, photosOf]);
  const hasPhotos = photos.some((photo) => !photo.trashedAt);
  const searching = Boolean(query) || filtered;

  return (
    <>
      <PageHeader title="Photos">
        <label className="flex h-11 w-full items-center gap-2 rounded-control bg-raised px-3 focus-within:outline-2 sm:w-72">
          <Search
            size={20}
            weight="Filled"
            aria-hidden
            className="text-muted"
          />
          <span className="sr-only">Search photos</span>
          <input
            type="search"
            placeholder="Month, person, colour or caption"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
        </label>
      </PageHeader>
      {hasPhotos && (
        <>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Segments
                label="Show"
                options={KINDS}
                value={kind}
                onChange={setKind}
              />
              <FiltersButton
                filters={filters}
                open={filtering}
                onToggle={() => setFiltering((open) => !open)}
              />
            </div>
            <TileSizeControl />
          </div>
          <FiltersPanel
            open={filtering}
            filters={filters}
            onChange={setFilters}
            people={people}
            cameras={cameras}
          />
          {searching && (
            <p className="mt-3 text-muted" aria-live="polite">
              {shown.length === 1 ? "1 item" : `${shown.length} items`}
            </p>
          )}
        </>
      )}
      {settings.showMemories && !searching && kind === "all" && (
        <Memories photos={photos} />
      )}
      <Gallery
        photos={shown}
        empty={
          searching ? (
            <EmptyState
              title="Nothing found"
              text={
                filtered
                  ? "Nothing matches these filters. Clear some of them to see more."
                  : "Try a month like “May 2024”, a person, a caption, a file name, or a camera."
              }
            />
          ) : hasPhotos ? (
            <EmptyState
              title={kind === "video" ? "No videos yet" : "No photos yet"}
              text="Choose All to see everything in your library."
            />
          ) : everything.some((photo) => !photo.trashedAt) ? (
            <EmptyState
              title="Everything is in folders"
              text="Open Folders to see them, or turn on Show in Photos in a folder's settings."
            />
          ) : (
            <EmptyState
              title="No photos yet"
              text="Upload photos and videos from this device. They are kept private on your own server."
              uploadHref="/upload"
            />
          )
        }
      />
    </>
  );
}
