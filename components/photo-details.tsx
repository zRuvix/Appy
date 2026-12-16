"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Camera, Eye, EyeSlash, Gallery, MapPoint, X } from "reicon-react";
import { formatBytes, formatDateTime } from "@/lib/format";
import { changePhotos, library } from "@/lib/library-store";
import { useStore } from "@/lib/store";
import { useIsSensitive } from "@/lib/sensitive";
import { PhotoPeople } from "./photo-people";
import { MAX_CAPTION, type Photo } from "@/lib/types";

function Caption({ photo }: { photo: Photo }) {
  const saved = photo.caption ?? "";
  const [text, setText] = useState(saved);

  return (
    <textarea
      aria-label="Caption"
      placeholder="Add a caption"
      rows={1}
      maxLength={MAX_CAPTION}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        const caption = text.trim();
        setText(caption);
        if (caption !== saved) void changePhotos([photo.id], { caption });
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === "Escape") event.currentTarget.blur();
      }}
      className="mb-6 field-sizing-content min-h-11 w-full resize-none rounded-control bg-background px-3 py-2.5 text-base placeholder:text-muted"
    />
  );
}

export function PhotoDetailsPanel({
  photo,
  onBlur,
  onClose,
}: {
  photo: Photo;
  onBlur: () => void;
  onClose: () => void;
}) {
  const { details } = photo;
  const { clock24 } = useStore(library).settings;
  const sensitive = useIsSensitive()(photo);
  const settings = [
    details.aperture && `f/${details.aperture}`,
    details.shutter && `${details.shutter} s`,
    details.focalLength && `${details.focalLength} mm`,
    details.iso && `ISO ${details.iso}`,
  ].filter((setting): setting is string => Boolean(setting));
  const megapixels = (photo.width * photo.height) / 1_000_000;

  return (
    <motion.aside
      aria-label="Photo details"
      initial={{ opacity: 0, y: 60 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 60 }}
      transition={{ type: "spring", stiffness: 380, damping: 36 }}
      className="absolute inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-10 max-h-[60vh] overflow-y-auto rounded-panel bg-raised p-5 text-foreground md:inset-x-auto md:top-2 md:right-2 md:bottom-2 md:max-h-none md:w-[324px]"
    >
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-xl font-bold">Details</h2>
        <button
          type="button"
          aria-label="Close details"
          onClick={onClose}
          className="-m-2 grid size-11 place-items-center rounded-control hover:bg-background"
        >
          <X size={20} weight="Filled" aria-hidden />
        </button>
      </div>

      <p className="mb-6 text-lg leading-snug">
        {formatDateTime(photo.takenAt, clock24)}
      </p>

      {!photo.trashedAt && <Caption key={photo.id} photo={photo} />}
      <PhotoPeople key={`people-${photo.id}`} photo={photo} />

      <dl className="grid grid-cols-[1.5rem_1fr] gap-x-3 gap-y-5">
        <dt>
          <Gallery size={22} weight="Filled" aria-label="File" />
        </dt>
        <dd className="min-w-0">
          <p className="break-words">{photo.name}</p>
          <p className="mt-1 text-sm tabular-nums leading-relaxed text-muted">
            {photo.hasThumb && (
              <>
                {photo.width} × {photo.height}
                {photo.kind === "image" && `, ${megapixels.toFixed(1)} MP`}
                <br />
              </>
            )}
            {formatBytes(photo.size)}
          </p>
        </dd>

        {(details.camera || settings.length > 0) && (
          <>
            <dt>
              <Camera size={22} weight="Filled" aria-label="Camera" />
            </dt>
            <dd className="min-w-0">
              <p>{details.camera}</p>
              <p className="text-muted">{details.lens}</p>
              {settings.length > 0 && (
                <p className="mt-2 flex flex-wrap gap-1.5 text-sm tabular-nums">
                  {settings.map((setting) => (
                    <span
                      key={setting}
                      className="rounded-md bg-background px-2 py-1"
                    >
                      {setting}
                    </span>
                  ))}
                </p>
              )}
            </dd>
          </>
        )}

        {details.latitude !== undefined && details.longitude !== undefined && (
          <>
            <dt>
              <MapPoint size={22} weight="Filled" aria-label="Place" />
            </dt>
            <dd>
              <a
                href={`https://www.openstreetmap.org/?mlat=${details.latitude}&mlon=${details.longitude}#map=15/${details.latitude}/${details.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                Open in map
              </a>
              <p className="mt-1 text-sm tabular-nums text-muted">
                {details.latitude.toFixed(4)}, {details.longitude.toFixed(4)}
              </p>
            </dd>
          </>
        )}
      </dl>

      {!photo.trashedAt && (
        <button
          type="button"
          onClick={() => {
            void changePhotos([photo.id], { blur: !sensitive });
            if (!sensitive) onBlur();
          }}
          className="mt-6 flex h-11 w-full items-center gap-3 rounded-control bg-background px-3 text-left font-semibold active:scale-98"
        >
          {sensitive ? (
            <Eye size={22} weight="Filled" aria-hidden />
          ) : (
            <EyeSlash size={22} weight="Filled" aria-hidden />
          )}
          {sensitive ? "Don’t blur this" : "Blur this"}
        </button>
      )}
    </motion.aside>
  );
}
