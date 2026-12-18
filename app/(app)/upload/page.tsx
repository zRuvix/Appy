"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { memo, useLayoutEffect, useRef } from "react";
import { AnimatePresence, animate, motion } from "framer-motion";
import { Check, Refresh, Upload as UploadIcon, X } from "reicon-react";
import { ApertureMark } from "@/components/aperture";
import { BlurMark } from "@/components/blurred";
import { quietButton } from "@/components/modal";
import { PageHeader } from "@/components/page-parts";
import { library } from "@/lib/library-store";
import { prefersCalm } from "@/lib/preferences";
import { useIsSensitive } from "@/lib/sensitive";
import { useStore } from "@/lib/store";
import {
  addUploads,
  canCancel,
  cancelUploads,
  clearFinished,
  dismissUpload,
  isActive,
  retryUpload,
  totalProgress,
  uploads,
  type Upload,
} from "@/lib/uploads";

function statusText(upload: Upload) {
  switch (upload.status) {
    case "waiting":
      return "Waiting";
    case "preparing":
      return "Reading photo details";
    case "uploading":
      return upload.progress < 1
        ? `${Math.round(upload.progress * 100)}%`
        : "Checking";
    case "saving":
      return "Saving";
    case "done":
      return "Uploaded";
    case "skipped":
      return "Already in your library";
    case "failed":
      return upload.error;
  }
}

const CAMERA = "upload-camera";
// Coming back to this page must not play the arrival again.
const arrived = new Set<number>();

/** Each print comes out of the camera and flies to its place. */
function useArrival(id: number) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const print = ref.current;
    const camera = document.getElementById(CAMERA);
    if (!print || !camera || arrived.has(id)) return;
    arrived.add(id);
    if (prefersCalm()) return;
    const from = camera.getBoundingClientRect();
    const to = print.getBoundingClientRect();
    const x = from.left + from.width / 2 - (to.left + to.width / 2);
    const y = from.bottom - to.height / 2 - (to.top + to.height / 2);
    const spin = ((id * 53) % 50) - 25;
    const delay = Math.min(1.2, (id % 16) * 0.07);
    print.style.opacity = "0";
    animate(
      print,
      { x: [x, 0], y: [y, 0], rotate: [spin, 0], scale: [0.35, 1] },
      { type: "spring", stiffness: 120, damping: 16, delay },
    );
    animate(print, { opacity: [0, 1] }, { duration: 0.12, delay });
  }, [id]);
  return ref;
}

const cornerButton =
  "absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-md bg-black/60 text-white transition-[background-color,scale] hover:bg-black/85 active:scale-90 pointer-coarse:size-9";

/** An instant print that develops from the bottom up as its file uploads. */
const Print = memo(function Print({ upload }: { upload: Upload }) {
  const { photos } = useStore(library);
  const photo = photos.find((item) => item.id === upload.photoId);
  const sensitive = useIsSensitive()(photo ?? upload);
  const arrival = useArrival(upload.id);
  const hidden = `${(1 - upload.progress) * 100}%`;
  // Prints never lie perfectly straight.
  const tilt = (((upload.id * 37) % 7) - 3) * 0.6;
  const { name } = upload.file;

  return (
    <motion.li
      layout
      exit={{ opacity: 0, scale: 0.4, rotate: tilt * 14, y: 60 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      className="w-[calc(50%-0.5rem)] max-w-48 sm:w-40"
    >
      <div ref={arrival}>
        <motion.div
          style={{ rotate: tilt }}
          whileHover={{ rotate: 0, scale: 1.04 }}
          transition={{ type: "spring", stiffness: 400, damping: 20 }}
          className="rounded-control bg-raised p-2 shadow-md"
        >
          <div
            style={{ backgroundColor: upload.color }}
            className="relative aspect-square overflow-hidden rounded-md"
          >
            {upload.thumbUrl && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- local file */}
                <img
                  src={upload.thumbUrl}
                  alt=""
                  className="absolute inset-0 size-full object-cover brightness-125 contrast-50 grayscale"
                />
                {/* eslint-disable-next-line @next/next/no-img-element -- local file */}
                <img
                  src={upload.thumbUrl}
                  alt=""
                  style={{ clipPath: `inset(${hidden} 0 0 0)` }}
                  className="absolute inset-0 size-full object-cover transition-[clip-path] duration-300"
                />
              </>
            )}
            {sensitive && upload.thumbUrl && (
              <span className="absolute inset-0 backdrop-blur-2xl">
                <BlurMark />
              </span>
            )}
            {upload.status === "uploading" && (
              <span
                style={{ top: hidden }}
                className="absolute inset-x-0 h-0.5 bg-film transition-[top] duration-300"
              />
            )}
            {upload.status === "done" && (
              <motion.span
                initial={{ scale: 0, rotate: -40 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 500, damping: 18 }}
                className="absolute right-1.5 bottom-1.5 grid size-7 place-items-center rounded-md bg-film text-ink"
              >
                <Check size={18} weight="Filled" aria-hidden />
              </motion.span>
            )}
            {upload.status === "failed" && upload.file.size > 0 && (
              <button
                type="button"
                onClick={() => retryUpload(upload.id)}
                className="absolute inset-0 grid place-content-center justify-items-center gap-1 bg-black/65 font-semibold text-white"
              >
                <Refresh size={22} weight="Filled" aria-hidden /> Try again
              </button>
            )}
            {canCancel(upload) && (
              <button
                type="button"
                aria-label={`Cancel ${name}`}
                title="Cancel"
                onClick={() => cancelUploads(upload.id)}
                className={cornerButton}
              >
                <X size={18} weight="Filled" aria-hidden />
              </button>
            )}
            {upload.status === "failed" && (
              <button
                type="button"
                aria-label={`Remove ${name} from the list`}
                title="Remove"
                onClick={() => dismissUpload(upload)}
                className={cornerButton}
              >
                <X size={18} weight="Filled" aria-hidden />
              </button>
            )}
          </div>
          <p className="mt-2 truncate text-sm font-semibold">{name}</p>
          <p
            className={`text-sm tabular-nums ${upload.status === "failed" ? "text-danger" : "truncate text-muted"}`}
          >
            {statusText(upload)}
          </p>
        </motion.div>
      </div>
    </motion.li>
  );
});

export default function UploadPage() {
  const { albums, folders } = useStore(library);
  const list = useStore(uploads);
  const input = useRef<HTMLInputElement>(null);

  const query = useSearchParams();
  const requested = query.get("album");
  const albumId = albums.some((album) => album.id === requested)
    ? requested
    : null;
  const wanted = query.get("folder");
  const folderId = folders.some((folder) => folder.id === wanted)
    ? wanted
    : null;
  const target = albumId
    ? `album=${albumId}`
    : folderId
      ? `folder=${folderId}`
      : "";

  const progress = totalProgress(list);
  const finished = list.filter((upload) => !isActive(upload)).length;

  return (
    <>
      <PageHeader title="Upload">
        {albums.length + folders.length > 0 && (
          <label className="flex items-center gap-2">
            <span className="text-muted">Add to</span>
            <select
              value={target}
              onChange={(event) =>
                window.history.replaceState(
                  null,
                  "",
                  event.target.value
                    ? `/upload?${event.target.value}`
                    : "/upload",
                )
              }
              className="h-11 max-w-48 rounded-control bg-raised px-3 text-base"
            >
              <option value="">Library only</option>
              {albums.length > 0 && (
                <optgroup label="Albums">
                  {albums.map((album) => (
                    <option key={album.id} value={`album=${album.id}`}>
                      {album.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {folders.length > 0 && (
                <optgroup label="Folders, kept out of Photos">
                  {folders.map((folder) => (
                    <option key={folder.id} value={`folder=${folder.id}`}>
                      {folder.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
        )}
      </PageHeader>

      <input
        ref={input}
        type="file"
        multiple
        accept="image/*,video/*"
        aria-label="Photos and videos"
        className="hidden"
        onChange={(event) => {
          addUploads(event.target.files ?? [], { albumId, folderId });
          // Lets the same file be chosen again.
          event.target.value = "";
        }}
      />
      <motion.button
        id={CAMERA}
        type="button"
        onClick={() => input.current?.click()}
        whileHover="aim"
        whileTap={{ scale: 0.97 }}
        className="relative z-10 mx-auto mt-6 flex aspect-square w-full max-w-72 flex-col items-center justify-center gap-5 rounded-panel bg-raised p-6 text-center md:max-w-80"
      >
        <motion.span
          variants={{ aim: { rotate: 30, scale: 1.05 } }}
          transition={{ type: "spring", stiffness: 180, damping: 14 }}
          className="block size-28 overflow-hidden rounded-panel md:size-32"
        >
          <ApertureMark open={progress ?? 0.25} className="size-full" />
        </motion.span>
        <span>
          <span className="flex items-center justify-center gap-2 text-xl font-bold">
            <UploadIcon size={22} weight="Filled" aria-hidden />
            {progress === null
              ? "Choose photos"
              : `${Math.round(progress * 100)}% uploaded`}
          </span>
          <span className="mt-1.5 block text-sm text-balance text-muted">
            <span className="pointer-coarse:hidden">
              Or drop them anywhere.{" "}
            </span>
            Photos and videos up to 2 GB each, in full quality.
          </span>
        </span>
        {/* The slot that prints come out of. */}
        <span
          aria-hidden
          className="absolute inset-x-12 bottom-2.5 h-1 rounded-sm bg-foreground/15"
        />
      </motion.button>

      {list.length > 0 && (
        <div className="mt-8 mb-6 flex flex-col items-center gap-3 text-center">
          <h2 className="text-xl font-bold" role="status">
            {progress === null
              ? `${finished} finished`
              : `${finished} of ${list.length} finished`}
          </h2>
          <div className="flex flex-wrap justify-center gap-2">
            {list.some(canCancel) && (
              <button
                type="button"
                onClick={() => cancelUploads()}
                className={quietButton}
              >
                {list.filter(canCancel).length === 1 ? "Cancel" : "Cancel all"}
              </button>
            )}
            {finished > 0 && (
              <>
                <button
                  type="button"
                  onClick={clearFinished}
                  className={quietButton}
                >
                  Clear finished
                </button>
                <Link
                  href={
                    albumId
                      ? `/albums/view?id=${albumId}`
                      : folderId
                        ? `/folders/view?id=${folderId}`
                        : "/"
                  }
                  className={quietButton}
                >
                  {albumId
                    ? "View album"
                    : folderId
                      ? "View folder"
                      : "View photos"}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
      <ul className="mx-auto flex max-w-5xl flex-wrap justify-center gap-4 pb-4 md:gap-5">
        <AnimatePresence mode="popLayout">
          {list.map((upload) => (
            <Print key={upload.id} upload={upload} />
          ))}
        </AnimatePresence>
      </ul>
    </>
  );
}
