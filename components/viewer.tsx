"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import {
  Album as AlbumIcon,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeSlash,
  Heart,
  InfoCircle,
  Pause,
  Play,
  Trash,
  Undo,
} from "reicon-react";
import { downloadPhotos } from "@/lib/download";
import { deleteHidden, hidePhotos, unhidePhotos } from "@/lib/hidden";
import {
  changePhotos,
  deletePhotos,
  library,
  trashPhotos,
} from "@/lib/library-store";
import { fileUrl } from "@/lib/request";
import { useIsSensitive } from "@/lib/sensitive";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";
import type { Photo } from "@/lib/types";
import { AlbumPicker } from "./album-picker";
import type { GalleryMode } from "./gallery";
import { blurredImage } from "./blurred";
import { ConfirmModal, primaryButton } from "./modal";
import { PhotoDetailsPanel } from "./photo-details";
import { VideoPlayer } from "./video-player";

const PANEL_WIDTH = 340;
const TOOLBAR = 66;
const ZOOM = 2.5;
const CONTROLS_SECONDS = 2.2;
const SPRING = { type: "spring", stiffness: 330, damping: 34 } as const;

type Size = { width: number; height: number };
type Placement = { x: number; y: number; scale: number; opacity: number };

function fit(photo: Photo, width: number, height: number): Size {
  const scale = Math.min(width / photo.width, height / photo.height);
  return { width: photo.width * scale, height: photo.height * scale };
}

const windowSize = (): Size => ({
  width: window.innerWidth,
  height: window.innerHeight,
});

/**
 * Where the photo goes. Details open beside it on wide screens, and cover the
 * lower 60% of the screen on phones.
 */
function placePhoto(photo: Photo, screen: Size, info: boolean) {
  const wide = screen.width >= 768;
  const width = screen.width - (info && wide ? PANEL_WIDTH : 0);
  const [top, height] =
    info && !wide
      ? [TOOLBAR, screen.height * 0.4 - TOOLBAR - 16]
      : [TOOLBAR, screen.height - TOOLBAR * 2];
  const size = fit(photo, width - (wide ? 32 : 0), height);
  return {
    stageWidth: width,
    size,
    left: (width - size.width) / 2,
    top: top + (height - size.height) / 2,
  };
}

/** Where the photo has to be so that it covers its tile in the grid. */
function tilePlacement(photo: Photo): Placement {
  // Next keeps earlier pages in the document but hidden, with empty tiles.
  const tile = [...document.querySelectorAll(`[data-photo="${photo.id}"]`)]
    .map((element) => element.getBoundingClientRect())
    .find((rect) => rect.width > 0);
  if (!tile) return { x: 0, y: 0, scale: 0.9, opacity: 0 };
  const screen = windowSize();
  return {
    x: tile.left + tile.width / 2 - screen.width / 2,
    y: tile.top + tile.height / 2 - screen.height / 2,
    scale: tile.width / placePhoto(photo, screen, false).size.width,
    opacity: 1,
  };
}

function useWindowSize() {
  const [size, setSize] = useState(windowSize);
  useEffect(() => {
    const update = () => setSize(windowSize());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return size;
}

function ViewerButton({
  label,
  pressed,
  onClick,
  className = "",
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      className={`grid size-11 place-items-center rounded-control transition-colors hover:bg-white/15 active:scale-95 ${pressed ? "text-film" : ""} ${className}`}
    >
      {children}
    </button>
  );
}

/** Keeps the screen on while `active`, where the browser can. */
function useScreenOn(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    const lock = navigator.wakeLock.request("screen").catch(() => null);
    return () => void lock.then((held) => held?.release());
  }, [active]);
}

/** True once the pointer and the keyboard have been still for a moment. */
function useIdle(active: boolean) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), CONTROLS_SECONDS * 1000);
    };
    wake();
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    events.forEach((name) => window.addEventListener(name, wake));
    return () => {
      clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, wake));
    };
  }, [active]);
  return active && idle;
}

/** Stands in for a sensitive photo until the owner asks to see it. */
function HiddenMedia({
  photo,
  size,
  onShow,
}: {
  photo: Photo;
  size: Size;
  onShow: () => void;
}) {
  return (
    <div
      style={{ ...size, backgroundColor: photo.color }}
      className="relative overflow-hidden rounded-tile"
    >
      {photo.hasThumb && (
        // eslint-disable-next-line @next/next/no-img-element -- private file
        <img
          src={fileUrl(photo.id, "thumb")}
          alt=""
          draggable={false}
          className={`absolute inset-0 size-full ${blurredImage}`}
          style={{ filter: "blur(60px)" }}
        />
      )}
      <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-black/35 p-4 text-center">
        <EyeSlash size={32} weight="Filled" aria-hidden />
        <p className="font-bold">This may show nudity</p>
        <button type="button" onClick={onShow} className={primaryButton}>
          {photo.kind === "video" ? "Show video" : "Show photo"}
        </button>
      </div>
    </div>
  );
}

function Media({
  photo,
  size,
  onEnded,
}: {
  photo: Photo;
  size: Size;
  /** Set during a slideshow, which then moves on. */
  onEnded?: () => void;
}) {
  const { settings } = useStore(library);
  const [failed, setFailed] = useState(false);

  if (photo.kind === "video" && !failed) {
    return (
      <VideoPlayer
        src={fileUrl(photo.id, "original")}
        poster={photo.hasThumb ? fileUrl(photo.id, "thumb") : undefined}
        size={size}
        knownDuration={photo.duration}
        autoPlay={settings.autoplayVideos || Boolean(onEnded)}
        loop={settings.loopVideos && !onEnded}
        onEnded={onEnded}
        onError={() => {
          setFailed(true);
          onEnded?.();
        }}
      />
    );
  }
  return (
    <div style={size} className="relative overflow-hidden rounded-tile">
      {photo.hasThumb && (
        // eslint-disable-next-line @next/next/no-img-element -- private file
        <img
          src={fileUrl(photo.id, "thumb")}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full"
        />
      )}
      {failed ? (
        <p className="absolute inset-0 grid place-items-center bg-black/70 p-6 text-center">
          This browser cannot show this file. Download it to open it.
        </p>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- private file
        <img
          src={fileUrl(photo.id, photo.hasPreview ? "preview" : "original")}
          alt={photo.name}
          draggable={false}
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full"
        />
      )}
    </div>
  );
}

const icon = { size: 22, weight: "Filled", "aria-hidden": true } as const;

export function Viewer({
  photos,
  index,
  mode,
  autoPlay = false,
  onMove,
  onClose,
}: {
  photos: Photo[];
  index: number;
  mode: GalleryMode;
  /** Starts as a slideshow. */
  autoPlay?: boolean;
  onMove: (id: string) => void;
  onClose: () => void;
}) {
  const photo = photos[index];
  const isSensitive = useIsSensitive();
  const { settings } = useStore(library);
  // Shown again only for as long as it stays open.
  const [shownId, setShownId] = useState<string | null>(null);
  const hidden = isSensitive(photo) && shownId !== photo.id;
  if (shownId && shownId !== photo.id) setShownId(null);
  const screen = useWindowSize();
  const [info, setInfo] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [direction, setDirection] = useState<number | "fade">(0);
  const [wantsPlay, setPlaying] = useState(autoPlay && photos.length > 1);
  const [entry] = useState(() => tilePlacement(photo));
  const [leaving, setLeaving] = useState<Placement | null>(null);
  const [dialog, setDialog] = useState<"album" | "delete" | null>(null);

  const playing = wantsPlay && !leaving && !dialog && !zoomed;
  const idle = useIdle(playing && !info);
  useScreenOn(playing);

  const { stageWidth, size, left, top } = placePhoto(photo, screen, info);

  const move = useCallback(
    (step: number) => {
      const next = photos[index + step];
      if (!next) return;
      setDirection(step);
      setZoomed(false);
      onMove(next.id);
    },
    [photos, index, onMove],
  );

  const playNext = useCallback(() => {
    const next = photos[(index + 1) % photos.length];
    setDirection("fade");
    onMove(next.id);
  }, [photos, index, onMove]);

  // A video moves on when it ends, and a photo after a few seconds.
  const timed = playing && (photo.kind === "image" || hidden);
  useEffect(() => {
    if (!timed) return;
    const timer = setTimeout(playNext, settings.slideSeconds * 1000);
    return () => clearTimeout(timer);
  }, [timed, playNext, settings.slideSeconds]);

  // The photo flies back to its tile first. `onClose` runs when it lands.
  const close = useCallback(() => {
    setZoomed(false);
    setInfo(false);
    setLeaving(tilePlacement(photo));
  }, [photo]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (document.querySelector("dialog[open]")) return;
      if (target.closest("textarea, input")) return;
      // The video player has its own use for the space bar.
      const video = photo.kind === "video" && !hidden;
      if (event.key === " " && !video && !target.closest("button, a")) {
        event.preventDefault();
        if (photos.length > 1) setPlaying((on) => !on);
      }
      if (event.key === "ArrowLeft") move(-1);
      if (event.key === "ArrowRight") move(1);
      if (event.key === "Escape") close();
      if (event.key === "i") setInfo((open) => !open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, close, photos.length, photo.kind, hidden]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    for (const near of [photos[index + 1], photos[index - 1]]) {
      if (near?.hasPreview) new Image().src = fileUrl(near.id, "preview");
    }
  }, [photos, index]);

  function onDragEnd(_event: unknown, { offset, velocity }: PanInfo) {
    if (zoomed) return;
    if (Math.abs(offset.y) > Math.abs(offset.x)) {
      if (offset.y > 110 || velocity.y > 600) close();
    } else if (offset.x < -70 || velocity.x < -500) move(1);
    else if (offset.x > 70 || velocity.x > 500) move(-1);
  }

  /** Runs an action that removes the photo, and shows the next one. */
  function removeWith(action: () => void) {
    const next = photos[index + 1] ?? photos[index - 1];
    if (next) {
      setDirection(photos[index + 1] ? 1 : -1);
      setZoomed(false);
      onMove(next.id);
    } else onClose();
    action();
  }

  const variants = {
    enter: (step: number | "fade") =>
      step === "fade"
        ? { x: 0, y: 0, scale: 1.07, opacity: 0 }
        : step === 0
          ? entry
          : { x: step * screen.width, y: 0, scale: 1, opacity: 1 },
    exit: (step: number | "fade") =>
      step === "fade"
        ? { opacity: 0, transition: { duration: 0.9 } }
        : step === 0
          ? { opacity: 0 }
          : { x: -step * screen.width, transition: SPRING },
  };
  const reach = zoomed
    ? {
        x: Math.max(0, (size.width * ZOOM - stageWidth) / 2),
        y: Math.max(0, (size.height * ZOOM - screen.height) / 2),
      }
    : { x: 0, y: 0 };
  const controls = leaving
    ? "pointer-events-none opacity-0"
    : idle
      ? "pointer-events-none opacity-0 transition-opacity duration-500"
      : "transition-opacity duration-200 starting:opacity-0";

  return (
    <motion.div
      role="dialog"
      aria-modal
      aria-label={photo.name}
      data-busy={playing || undefined}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.12 }}
      className={`fixed inset-0 z-40 overflow-hidden text-white ${idle ? "cursor-none" : ""}`}
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: leaving ? 0 : 1 }}
        transition={{ duration: 0.25 }}
        className="absolute inset-0 bg-black"
      />

      <div
        className="absolute inset-y-0 left-0"
        style={{ width: stageWidth }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <AnimatePresence custom={direction}>
          <motion.div
            key={photo.id}
            custom={direction}
            variants={variants}
            initial="enter"
            animate={
              leaving ?? { x: 0, y: 0, scale: zoomed ? ZOOM : 1, opacity: 1 }
            }
            exit="exit"
            transition={
              direction === "fade" && !leaving && !zoomed
                ? { duration: 0.9, ease: [0.2, 0.7, 0.2, 1] }
                : SPRING
            }
            onAnimationComplete={() => {
              if (leaving) onClose();
            }}
            drag={photo.kind === "image" && !leaving}
            dragDirectionLock={!zoomed}
            dragConstraints={{
              left: -reach.x,
              right: reach.x,
              top: -reach.y,
              bottom: reach.y,
            }}
            dragElastic={zoomed ? 0.1 : 0.8}
            onDragEnd={onDragEnd}
            onDoubleClick={() => {
              if (photo.kind === "image" && !hidden)
                setZoomed((value) => !value);
            }}
            style={{ ...size, left, top }}
            className={`absolute touch-none ${zoomed ? "cursor-grab active:cursor-grabbing" : ""}`}
          >
            {hidden ? (
              <HiddenMedia
                photo={photo}
                size={size}
                onShow={() => setShownId(photo.id)}
              />
            ) : (
              <Media
                photo={photo}
                size={size}
                onEnded={playing ? playNext : undefined}
              />
            )}
          </motion.div>
        </AnimatePresence>

        <div
          className={`absolute inset-x-0 top-0 flex items-center bg-linear-to-b from-black/70 to-transparent px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-4 ${controls}`}
        >
          <ViewerButton label="Back" onClick={close}>
            <ArrowLeft {...icon} />
          </ViewerButton>
          <div className="ml-auto flex">
            {photos.length > 1 && mode !== "trash" && mode !== "hidden" && (
              <ViewerButton
                label={wantsPlay ? "Pause slideshow" : "Play slideshow"}
                pressed={wantsPlay}
                onClick={() => {
                  setZoomed(false);
                  setPlaying(!wantsPlay);
                }}
              >
                <motion.span
                  key={String(wantsPlay)}
                  initial={{ scale: 0.5, rotate: -50 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", stiffness: 420, damping: 16 }}
                >
                  {wantsPlay ? <Pause {...icon} /> : <Play {...icon} />}
                </motion.span>
              </ViewerButton>
            )}
            {mode === "hidden" ? (
              <>
                <ViewerButton
                  label="Show in Photos again"
                  onClick={() =>
                    removeWith(() => void unhidePhotos([photo.id]))
                  }
                >
                  <Eye {...icon} />
                </ViewerButton>
                <ViewerButton
                  label="Download"
                  onClick={() => void downloadPhotos([photo])}
                >
                  <Download {...icon} />
                </ViewerButton>
                <ViewerButton
                  label="Delete forever"
                  onClick={() => setDialog("delete")}
                >
                  <Trash {...icon} />
                </ViewerButton>
              </>
            ) : mode === "trash" ? (
              <>
                <ViewerButton
                  label="Restore"
                  onClick={() =>
                    removeWith(async () => {
                      if (await changePhotos([photo.id], { trashed: false })) {
                        showToast("Restored");
                      }
                    })
                  }
                >
                  <Undo {...icon} />
                </ViewerButton>
                <ViewerButton
                  label="Delete forever"
                  onClick={() => setDialog("delete")}
                >
                  <Trash {...icon} />
                </ViewerButton>
              </>
            ) : (
              <>
                <ViewerButton
                  label="Favorite"
                  pressed={photo.favorite}
                  onClick={() =>
                    void changePhotos([photo.id], { favorite: !photo.favorite })
                  }
                >
                  <motion.span
                    key={String(photo.favorite)}
                    initial={{ scale: 0.6 }}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 500, damping: 12 }}
                  >
                    <Heart {...icon} />
                  </motion.span>
                </ViewerButton>
                <ViewerButton
                  label="Add to album"
                  onClick={() => setDialog("album")}
                >
                  <AlbumIcon {...icon} />
                </ViewerButton>
                <ViewerButton
                  label="Download"
                  onClick={() => void downloadPhotos([photo])}
                >
                  <Download {...icon} />
                </ViewerButton>
                <ViewerButton
                  label="Move to Hidden"
                  onClick={() => removeWith(() => void hidePhotos([photo.id]))}
                >
                  <EyeSlash {...icon} />
                </ViewerButton>
                <ViewerButton
                  label="Move to trash"
                  onClick={() => removeWith(() => void trashPhotos([photo.id]))}
                >
                  <Trash {...icon} />
                </ViewerButton>
              </>
            )}
            <ViewerButton
              label="Details"
              pressed={info}
              onClick={() => setInfo((open) => !open)}
            >
              <InfoCircle {...icon} />
            </ViewerButton>
          </div>
        </div>

        {photo.caption && photo.kind === "image" && !zoomed && !leaving && (
          <motion.p
            key={`caption-${photo.id}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className={`pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 to-transparent px-6 pt-10 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-lg text-balance ${info ? "max-md:hidden" : ""}`}
          >
            <span className="line-clamp-3">{photo.caption}</span>
          </motion.p>
        )}

        {timed && (
          <motion.span
            key={`timer-${photo.id}`}
            aria-hidden
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: settings.slideSeconds, ease: "linear" }}
            className="absolute inset-x-0 bottom-0 h-1 origin-left bg-film"
          />
        )}

        {index > 0 && (
          <ViewerButton
            label="Previous"
            onClick={() => move(-1)}
            className={`absolute top-1/2 left-3 -translate-y-1/2 bg-black/50 pointer-coarse:hidden ${controls}`}
          >
            <ChevronLeft {...icon} />
          </ViewerButton>
        )}
        {index < photos.length - 1 && (
          <ViewerButton
            label="Next"
            onClick={() => move(1)}
            className={`absolute top-1/2 right-3 -translate-y-1/2 bg-black/50 pointer-coarse:hidden ${controls}`}
          >
            <ChevronRight {...icon} />
          </ViewerButton>
        )}
      </div>

      <AnimatePresence>
        {info && (
          <PhotoDetailsPanel
            photo={photo}
            onBlur={() => setShownId(null)}
            onClose={() => setInfo(false)}
          />
        )}
      </AnimatePresence>

      {dialog === "album" && (
        <AlbumPicker photoIds={[photo.id]} onClose={() => setDialog(null)} />
      )}
      {dialog === "delete" && (
        <ConfirmModal
          title="Delete forever?"
          text="This item will be deleted from your server. This cannot be undone."
          confirmLabel="Delete forever"
          onConfirm={() =>
            removeWith(
              () =>
                void (mode === "hidden"
                  ? deleteHidden([photo.id])
                  : deletePhotos([photo.id])),
            )
          }
          onClose={() => setDialog(null)}
        />
      )}
    </motion.div>
  );
}
