"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  type MotionValue,
} from "framer-motion";
import { Settings2, Upload } from "reicon-react";
import { usePeople } from "@/lib/faces-store";
import { countItems, formatBytes } from "@/lib/format";
import { inPhotos, library } from "@/lib/library-store";
import { isFirstTime, prefersCalm } from "@/lib/preferences";
import { fileUrl } from "@/lib/request";
import { useIsSensitive } from "@/lib/sensitive";
import { useStore } from "@/lib/store";
import { totalProgress, uploads } from "@/lib/uploads";
import { isCurrent, usePages } from "./app-pages";
import { BlurMark, blurredImage } from "./blurred";
import { LockButton } from "./lock-button";
import { ThemeToggle } from "./theme-toggle";

/*
 * On phones the menu lies behind the page. Opening it swings the page aside
 * like a card, and a swipe anywhere on the page moves it with the finger.
 */

const PHONE = "(width < 48rem)";
const SPRING = { type: "spring", stiffness: 330, damping: 34 } as const;
/** How far the finger moves before it is a swipe, and not a tap. */
const SLOP = 10;
/** A quick flick opens or closes the menu, in pixels per second. */
const FLICK = 350;
const HINT_AFTER_MS = 900;

const menuWidth = () => Math.min(window.innerWidth * 0.76, 320);

/** Puts the page where it belongs for a menu that is `open` from 0 to 1. */
function placePage(page: HTMLElement, open: number) {
  const { style } = page;
  if (open === 0) {
    // Any transform at all would misplace the fixed parts inside the page.
    style.transform = style.transformOrigin = style.clipPath = "";
    return;
  }
  const above = window.scrollY;
  const below = page.offsetHeight - above - window.innerHeight;
  style.transformOrigin = `0 ${above + window.innerHeight / 2}px`;
  style.transform = `perspective(1100px) translateX(${open * menuWidth()}px) rotateY(${open * -13}deg) scale(${1 - open * 0.14})`;
  // Only the part on screen becomes the card.
  style.clipPath = `inset(${above}px 0 ${Math.max(0, below)}px 0 round ${open * 28}px)`;
}

/** Whether a swipe that starts here belongs to something else. */
function isTaken(target: Element, page: Element) {
  if (target.closest("input, textarea, select, [role=dialog], dialog")) {
    return true;
  }
  for (
    let element: Element | null = target;
    element && element !== page;
    element = element.parentElement
  ) {
    const scrolls = element.scrollWidth > element.clientWidth + 1;
    if (scrolls && /auto|scroll/.test(getComputedStyle(element).overflowX)) {
      return true;
    }
  }
  return false;
}

/** Three lines that become a cross while the menu opens. */
function MenuIcon({ progress }: { progress: MotionValue<number> }) {
  const [open, setOpen] = useState(0);
  useMotionValueEvent(progress, "change", setOpen);
  const line = "absolute inset-x-0 h-[3px] rounded-[2px] bg-current";
  return (
    <span aria-hidden className="relative block h-[17px] w-[22px]">
      <span
        style={{
          transform: `translateY(${open * 7}px) rotate(${open * 45}deg)`,
        }}
        className={`${line} top-0`}
      />
      <span
        style={{ transform: `scaleX(${1 - open})`, opacity: 1 - open }}
        className={`${line} top-[7px] origin-left`}
      />
      <span
        style={{
          transform: `translateY(${open * -7}px) rotate(${open * -45}deg)`,
        }}
        className={`${line} bottom-0`}
      />
    </span>
  );
}

function MenuAlbums({ onPick }: { onPick: () => void }) {
  const { photos, albums } = useStore(library);
  const isSensitive = useIsSensitive();
  const recent = albums
    .map((album) => ({
      album,
      cover: photos.find(
        (photo) =>
          !photo.trashedAt &&
          photo.hasThumb &&
          photo.albumIds.includes(album.id),
      ),
    }))
    .filter(({ cover }) => cover)
    .slice(0, 4);
  if (recent.length === 0) return null;
  return (
    <ul className="menu-item mt-4 grid grid-cols-4 gap-2 px-1">
      {recent.map(({ album, cover }) => (
        <li key={album.id}>
          <Link
            href={`/albums/view?id=${album.id}`}
            onClick={onPick}
            className="block text-center text-xs"
          >
            <span
              style={{ backgroundColor: cover!.color }}
              className="relative block aspect-square overflow-hidden rounded-control"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- private file */}
              <img
                src={fileUrl(cover!.id, "thumb")}
                alt=""
                className={`size-full object-cover ${isSensitive(cover!) ? blurredImage : ""}`}
              />
              {isSensitive(cover!) && <BlurMark size={16} />}
            </span>
            <span className="mt-1 block truncate text-muted">{album.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function MenuStorage() {
  const { photos, space } = useStore(library);
  const bytes = photos.reduce((sum, photo) => sum + photo.size, 0);
  return (
    <div className="menu-item px-3 text-sm text-muted">
      {space && (
        <span
          aria-hidden
          className="mb-2 block h-1.5 overflow-hidden rounded-sm bg-foreground/15"
        >
          <span
            style={{ width: `${(1 - space.free / space.total) * 100}%` }}
            className="block h-full bg-film"
          />
        </span>
      )}
      {formatBytes(bytes)} of photos
      {space && `, ${formatBytes(space.free)} free`}
    </div>
  );
}

const tool =
  "flex h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold bg-background";

function Menu({ onPick }: { onPick: () => void }) {
  const pathname = usePathname();
  const pages = usePages();
  const { photos, albums, folders } = useStore(library);
  const people = usePeople().filter(({ person }) => !person.hidden).length;
  const progress = totalProgress(useStore(uploads));

  const kept = photos.filter((photo) => !photo.trashedAt);
  const counts: Record<string, string | number> = {
    "/": kept.filter(inPhotos(folders)).length,
    "/albums": albums.length,
    "/folders": folders.length,
    "/people": people,
    "/upload": progress === null ? "" : `${Math.round(progress * 100)}%`,
    "/favorites": kept.filter((photo) => photo.favorite).length,
    "/trash": photos.length - kept.length,
  };

  return (
    <>
      <div className="menu-item mb-5 px-3">
        <p className="text-3xl font-extrabold">Appy</p>
        <p className="text-sm text-muted">{countItems(kept.length)}</p>
      </div>

      <nav aria-label="Main" className="grid gap-1">
        {pages.map(({ href, label, Icon }, index) => {
          const active = isCurrent(href, pathname);
          return (
            <Link
              key={href}
              href={href}
              onClick={onPick}
              aria-current={active ? "page" : undefined}
              style={{ "--order": index + 1 } as React.CSSProperties}
              className={`menu-item relative flex h-12 items-center gap-4 rounded-control px-3 text-lg font-bold active:scale-97 ${active ? "text-ink" : ""}`}
            >
              {active && (
                <motion.span
                  layoutId="active-menu"
                  transition={{ type: "spring", stiffness: 480, damping: 36 }}
                  className="absolute inset-0 rounded-control bg-film"
                />
              )}
              <Icon
                size={24}
                weight="Filled"
                aria-hidden
                className="relative shrink-0"
              />
              <span className="relative">{label}</span>
              <span
                className={`relative ml-auto text-sm tabular-nums ${active ? "" : "text-muted"}`}
              >
                {counts[href] || ""}
              </span>
            </Link>
          );
        })}
      </nav>

      <MenuAlbums onPick={onPick} />

      <div className="mt-auto grid gap-4 pt-6">
        <MenuStorage />
        <div className="menu-item flex gap-2">
          <Link
            href="/settings"
            onClick={onPick}
            aria-current={pathname === "/settings" ? "page" : undefined}
            className={`${tool} rounded-control active:scale-95 ${pathname === "/settings" ? "bg-film! text-ink" : ""}`}
          >
            <Settings2 size={22} weight="Filled" aria-hidden /> Settings
          </Link>
          <ThemeToggle className={tool}>
            {(next) => (next === "dark" ? "Black" : "Cream")}
          </ThemeToggle>
          <LockButton className={tool}>Lock</LockButton>
        </div>
      </div>
    </>
  );
}

type Swipe = {
  pointer: number;
  x: number;
  y: number;
  /** How far open the menu was when the finger came down. */
  from: number;
  moving: boolean;
  lastX: number;
  lastTime: number;
  speed: number;
};

/** Wraps the page. On wide screens it only passes its children on. */
export function MobileMenu({ children }: { children: React.ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const swipe = useRef<Swipe | null>(null);
  const progress = useMotionValue(0);
  /** Whether any of the menu can be seen. */
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);
  const uploading = totalProgress(useStore(uploads));

  useMotionValueEvent(progress, "change", (value) => {
    if (page.current) placePage(page.current, value);
    menu.current?.style.setProperty("--menu", String(value));
  });

  function settle(next: boolean, speed = 0) {
    if (next) setShown(true);
    setOpen(next);
    const done = () => {
      // Springs stop a little beside their target.
      progress.set(next ? 1 : 0);
      if (!next) setShown(false);
    };
    if (prefersCalm()) return done();
    animate(progress, next ? 1 : 0, {
      ...SPRING,
      velocity: speed / menuWidth(),
      onComplete: done,
    });
  }

  useEffect(() => {
    if (!shown) return;
    document.body.style.overflow = "hidden";
    const reset = () => {
      progress.stop();
      progress.set(0);
      setOpen(false);
      setShown(false);
    };
    // Turning a tablet can bring back the fixed sidebar.
    const phone = matchMedia(PHONE);
    phone.addEventListener("change", reset);
    return () => {
      document.body.style.overflow = "";
      phone.removeEventListener("change", reset);
    };
  }, [shown, progress]);

  // The first visit shows for a moment that something lies behind the page.
  const ready = useStore(library).status === "ready";
  useEffect(() => {
    if (!ready || !matchMedia(PHONE).matches || prefersCalm()) return;
    const timer = setTimeout(() => {
      if (progress.get() !== 0 || document.querySelector("[role=dialog]")) {
        return;
      }
      if (!isFirstTime("menu-hint")) return;
      setShown(true);
      animate(progress, [0, 0.2, 0.2, 0], {
        duration: 1.5,
        times: [0, 0.35, 0.6, 1],
        ease: "easeInOut",
        onComplete: () => {
          progress.set(0);
          setShown(false);
        },
      });
    }, HINT_AFTER_MS);
    return () => clearTimeout(timer);
  }, [ready, progress]);

  // The keyboard goes where the eyes go.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>("a")?.focus();
    else if (wasOpen.current) button.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch" || !matchMedia(PHONE).matches) return;
    if (!event.isPrimary) return void (swipe.current = null);
    const from = progress.get();
    if (from === 0 && isTaken(event.target as Element, event.currentTarget)) {
      return;
    }
    swipe.current = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from,
      moving: false,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      speed: 0,
    };
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const current = swipe.current;
    if (current?.pointer !== event.pointerId) return;
    const across = event.clientX - current.x;
    const down = event.clientY - current.y;
    if (!current.moving) {
      if (Math.hypot(across, down) < SLOP) return;
      const opens = across > Math.abs(down) * 1.2;
      const closes = -across > Math.abs(down) * 1.2 && current.from > 0;
      if (!opens && !closes) return void (swipe.current = null);
      current.moving = true;
      // Ends the press on whatever is under the finger.
      event.currentTarget.setPointerCapture(event.pointerId);
      progress.stop();
      setShown(true);
    }
    const passed = event.timeStamp - current.lastTime;
    if (passed > 0) {
      const now = ((event.clientX - current.lastX) / passed) * 1000;
      current.speed = current.speed * 0.4 + now * 0.6;
    }
    current.lastX = event.clientX;
    current.lastTime = event.timeStamp;
    const next = current.from + across / menuWidth();
    progress.set(Math.min(1, Math.max(0, next)));
  }

  function onPointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    const current = swipe.current;
    if (current?.pointer !== event.pointerId) return;
    swipe.current = null;
    if (!current.moving) return;
    const { speed } = current;
    const flicked = Math.abs(speed) > FLICK;
    settle(flicked ? speed > 0 : progress.get() > 0.4, speed);
  }

  return (
    <>
      <div
        ref={menu}
        id="menu"
        inert={!open}
        onKeyDown={(event) => {
          if (event.key === "Escape") settle(false);
        }}
        className={`fixed inset-0 z-0 bg-raised md:hidden ${shown ? "" : "invisible"}`}
      >
        <div className="flex h-full w-[min(76vw,320px)] flex-col overflow-y-auto overscroll-contain px-3 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          {shown && <Menu onPick={() => settle(false)} />}
        </div>
      </div>

      {/* Without this, the page that swings out would widen the screen. It lies
          over the menu, so touches have to pass through it. */}
      <div className="pointer-events-none relative z-10 flex flex-1 flex-col overflow-clip md:pointer-events-auto md:contents">
        <div
          ref={page}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          className="pointer-events-auto relative flex min-h-dvh flex-1 touch-pan-y touch-pinch-zoom flex-col bg-background md:contents"
        >
          <header
            inert={open}
            className="sticky top-0 z-20 flex items-center justify-between bg-background pt-[max(0.375rem,env(safe-area-inset-top))] pr-2 pb-1 pl-3 md:hidden"
          >
            <div className="flex items-center gap-3">
              <button
                ref={button}
                type="button"
                aria-label="Open menu"
                aria-expanded={open}
                aria-controls="menu"
                onClick={() => settle(true)}
                className="grid size-11 place-items-center rounded-control bg-raised transition-[scale] active:scale-92"
              >
                <MenuIcon progress={progress} />
              </button>
              <Link href="/" className="text-xl font-extrabold">
                Appy
              </Link>
            </div>
            <Link
              href="/upload"
              aria-label={
                uploading === null
                  ? "Upload"
                  : `Upload, ${Math.round(uploading * 100)}% done`
              }
              className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-control px-2.5 font-bold tabular-nums active:scale-95"
            >
              {uploading !== null && `${Math.round(uploading * 100)}%`}
              <Upload size={24} weight="Filled" aria-hidden />
            </Link>
          </header>
          <div inert={open} className="contents">
            {children}
          </div>
          {shown && (
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => settle(false)}
              className="absolute inset-0 z-30 md:hidden"
            />
          )}
        </div>
      </div>
    </>
  );
}
