"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Backward10Seconds,
  Forward10Seconds,
  Maximize,
  Minimize,
  Pause,
  Pip,
  Play,
  VolumeHigh,
  VolumeLow,
  VolumeX,
} from "reicon-react";
import { formatDuration } from "@/lib/format";
import { ApertureMark } from "./aperture";

const SKIP = 10;
const HIDE_MS = 2400;
const DOUBLE_TAP_MS = 280;
const SPEEDS = [0.5, 1, 1.25, 1.5, 2];

// The next video starts as loud as the last one.
let lastSound = { volume: 1, muted: false };

const icon = { size: 20, weight: "Filled", "aria-hidden": true } as const;

function PlayerButton({
  label,
  onClick,
  className = "",
  children,
}: {
  label: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`grid size-10 shrink-0 place-items-center rounded-control transition-[background-color,scale] hover:bg-white/15 active:scale-90 ${className}`}
    >
      {children}
    </button>
  );
}

/** A bar over an invisible range input, so keyboards and readers can use it. */
function Bar({
  label,
  value,
  max,
  step,
  text,
  onChange,
  className = "",
  children,
}: {
  label: string;
  value: number;
  max: number;
  /** How far an arrow key moves it. */
  step: number;
  text: string;
  onChange: (value: number) => void;
  className?: string;
  children?: React.ReactNode;
}) {
  const share = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className={`group/bar relative flex h-6 items-center ${className}`}>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={text}
        min={0}
        max={max || 1}
        step="any"
        value={Math.min(value, max || 1)}
        onChange={(event) => onChange(Number(event.target.value))}
        onKeyDown={(event) => {
          const way = {
            ArrowRight: 1,
            ArrowUp: 1,
            ArrowLeft: -1,
            ArrowDown: -1,
          }[event.key];
          if (!way) return;
          event.preventDefault();
          onChange(Math.min(max, Math.max(0, value + way * step)));
        }}
        className="peer absolute inset-0 z-10 size-full cursor-pointer touch-none opacity-0"
      />
      <span className="relative h-1.5 w-full overflow-hidden rounded-sm bg-white/25 transition-[height] group-hover/bar:h-2.5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3">
        {children}
        <span
          style={{ transform: `scaleX(${share})` }}
          className="absolute inset-0 origin-left bg-film"
        />
      </span>
      <span
        style={{ left: `${share * 100}%` }}
        className="pointer-events-none absolute size-4 -translate-x-1/2 scale-75 rounded-[5px] bg-film shadow-md transition-[scale] group-hover/bar:scale-110 group-active/bar:scale-125"
      />
    </div>
  );
}

export function VideoPlayer({
  src,
  poster,
  size,
  knownDuration = 0,
  autoPlay,
  loop,
  onEnded,
  onError,
}: {
  src: string;
  poster?: string;
  size: { width: number; height: number };
  /** Used when the file does not say how long it is. */
  knownDuration?: number;
  autoPlay: boolean;
  loop: boolean;
  onEnded?: () => void;
  onError: () => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const lastTap = useRef({ time: 0, x: 0 });
  const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(autoPlay);
  const [startsItself] = useState(autoPlay);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(knownDuration);
  const [loaded, setLoaded] = useState(0);
  const [sound, setSound] = useState(lastSound);
  const [speed, setSpeed] = useState(1);
  const [full, setFull] = useState(false);
  const [active, setActive] = useState(true);
  const [pointAt, setPointAt] = useState<number | null>(null);
  /** The sign that flashes after a key or a tap. */
  const [flash, setFlash] = useState<{ id: number; what: string } | null>(null);

  const show = (what: string) =>
    setFlash((old) => ({ id: (old?.id ?? 0) + 1, what }));

  function togglePlay() {
    const element = video.current!;
    if (element.paused) {
      element.play().catch(() => {});
      show("play");
    } else {
      element.pause();
      show("pause");
    }
  }

  function seek(to: number) {
    const next = Math.min(duration || to, Math.max(0, to));
    video.current!.currentTime = next;
    setTime(next);
  }

  function skip(seconds: number) {
    seek(video.current!.currentTime + seconds);
    show(seconds > 0 ? "forward" : "back");
  }

  function changeSound(next: typeof sound) {
    lastSound = next;
    setSound(next);
    video.current!.volume = next.volume;
    video.current!.muted = next.muted;
  }
  const toggleMute = () =>
    changeSound(
      sound.volume === 0
        ? { volume: 1, muted: false }
        : { ...sound, muted: !sound.muted },
    );

  function changeSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    video.current!.playbackRate = next;
    setSpeed(next);
  }

  function toggleFull() {
    const iPhone = video.current as HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
    };
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (document.fullscreenEnabled) {
      frame.current!.requestFullscreen().catch(() => {});
    } else iPhone.webkitEnterFullscreen?.();
  }

  function togglePip() {
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture();
    } else video.current!.requestPictureInPicture().catch(() => {});
  }

  useEffect(() => {
    const element = video.current!;
    element.volume = lastSound.volume;
    element.muted = lastSound.muted;
    // Browsers can refuse sound before the first click. Then it waits.
    if (startsItself) element.play().catch(() => setLoading(false));
    const onFull = () => setFull(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", onFull);
    const tap = tapTimer;
    return () => {
      clearTimeout(tap.current);
      element.pause();
      document.removeEventListener("fullscreenchange", onFull);
    };
  }, [startsItself]);

  // Moves the bar smoothly, and not just four times a second.
  useEffect(() => {
    if (!playing) return;
    let id = requestAnimationFrame(function next() {
      setTime(video.current?.currentTime ?? 0);
      id = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(id);
  }, [playing]);

  useEffect(() => {
    if (!active || !playing) return;
    const timer = setTimeout(() => setActive(false), HIDE_MS);
    return () => clearTimeout(timer);
  }, [active, playing, time === 0, pointAt, sound, speed]); // eslint-disable-line react-hooks/exhaustive-deps -- each of these is the owner using the controls

  // The newest functions, for a listener that is only added once.
  const keys = useRef<Record<string, () => void>>({});
  useEffect(() => {
    keys.current = {
      " ": togglePlay,
      k: togglePlay,
      j: () => skip(-SKIP),
      l: () => skip(SKIP),
      m: toggleMute,
      f: toggleFull,
    };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      if (target.closest("textarea, input:not([type=range])")) return;
      if (event.key === " " && target.closest("button, a")) return;
      const run = keys.current[event.key.toLowerCase()];
      if (!run) return;
      event.preventDefault();
      setActive(true);
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Touch: one tap shows the controls, two taps on a side skip. */
  function onTouchTap(event: React.PointerEvent) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const now = event.timeStamp;
    const previous = lastTap.current;
    lastTap.current = { time: now, x };
    if (now - previous.time < DOUBLE_TAP_MS && Math.abs(x - previous.x) < 0.3) {
      clearTimeout(tapTimer.current);
      lastTap.current.time = 0;
      if (x < 0.35) skip(-SKIP);
      else if (x > 0.65) skip(SKIP);
      else toggleFull();
      return;
    }
    tapTimer.current = setTimeout(() => setActive((on) => !on), DOUBLE_TAP_MS);
  }

  const visible = active || !playing;
  const silent = sound.muted || sound.volume === 0;
  const VolumeIcon = silent
    ? VolumeX
    : sound.volume < 0.5
      ? VolumeLow
      : VolumeHigh;
  const FLASHES: Record<string, React.ReactNode> = {
    play: <Play size={30} weight="Filled" />,
    pause: <Pause size={30} weight="Filled" />,
    back: <Backward10Seconds size={30} weight="Filled" />,
    forward: <Forward10Seconds size={30} weight="Filled" />,
  };

  return (
    <div
      ref={frame}
      style={size}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse") setActive(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse" && playing) setActive(false);
      }}
      onFocus={() => setActive(true)}
      className={`@container relative overflow-hidden rounded-tile bg-black text-white select-none fullscreen:size-full! fullscreen:rounded-none ${visible ? "" : "cursor-none"}`}
    >
      <video
        ref={video}
        src={src}
        poster={poster}
        playsInline
        loop={loop}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onWaiting={() => setLoading(true)}
        onPlaying={() => setLoading(false)}
        onCanPlay={() => setLoading(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onDurationChange={(event) => {
          const { duration: found } = event.currentTarget;
          if (Number.isFinite(found) && found > 0) setDuration(found);
        }}
        onProgress={(event) => {
          const { buffered } = event.currentTarget;
          if (buffered.length) setLoaded(buffered.end(buffered.length - 1));
        }}
        onEnded={onEnded}
        onError={onError}
        className="size-full object-contain"
      />

      {/* Clicks and taps on the picture. */}
      <div
        aria-hidden
        onPointerUp={(event) => {
          if (event.pointerType === "touch") onTouchTap(event);
          else if (event.button === 0) togglePlay();
        }}
        onDoubleClick={(event) => {
          event.stopPropagation();
          if (matchMedia("(pointer: fine)").matches) toggleFull();
        }}
        className="absolute inset-0"
      />

      {loading && (
        <motion.span
          aria-label="Loading"
          role="status"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.6, ease: "linear", repeat: Infinity }}
          className="pointer-events-none absolute top-1/2 left-1/2 -mt-6 -ml-6 size-12 overflow-hidden rounded-control"
        >
          <ApertureMark open={0.35} className="size-full" />
        </motion.span>
      )}

      {/* A large button while it stands still. */}
      <AnimatePresence>
        {!playing && !loading && (
          <motion.button
            type="button"
            aria-label="Play"
            onClick={togglePlay}
            initial={{ opacity: 0, scale: 0.5, rotate: -45 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 1.7, rotate: 20 }}
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: "spring", stiffness: 380, damping: 22 }}
            className="absolute top-1/2 left-1/2 -mt-8 -ml-8 grid size-16 place-items-center rounded-panel bg-film text-ink shadow-lg"
          >
            <Play size={30} weight="Filled" aria-hidden />
          </motion.button>
        )}
      </AnimatePresence>

      {flash && flash.what !== "pause" && (
        <motion.span
          key={flash.id}
          aria-hidden
          initial={{ opacity: 0.95, scale: 0.7 }}
          animate={{ opacity: 0, scale: 1.45 }}
          transition={{ duration: 0.55, ease: "easeOut" }}
          className={`pointer-events-none absolute top-1/2 -mt-7 -ml-7 grid size-14 place-items-center rounded-panel bg-black/60 ${
            flash.what === "back"
              ? "left-1/5"
              : flash.what === "forward"
                ? "left-4/5"
                : "left-1/2"
          }`}
        >
          {FLASHES[flash.what]}
        </motion.span>
      )}

      <motion.div
        initial={false}
        animate={visible ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
        transition={{ type: "spring", stiffness: 420, damping: 36 }}
        className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 via-black/50 to-transparent px-3 pt-10 pb-2 in-[:fullscreen]:px-6 in-[:fullscreen]:pb-[max(1rem,env(safe-area-inset-bottom))] ${visible ? "" : "pointer-events-none"}`}
      >
        <div
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            setPointAt(
              Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
            );
          }}
          onPointerLeave={() => setPointAt(null)}
          className="relative"
        >
          {pointAt !== null && duration > 0 && (
            <span
              style={{
                left: `clamp(1.25rem, ${pointAt * 100}%, 100% - 1.25rem)`,
              }}
              className="pointer-events-none absolute bottom-6 -translate-x-1/2 rounded-md bg-film px-1.5 py-0.5 text-xs font-bold text-ink tabular-nums"
            >
              {formatDuration(pointAt * duration)}
            </span>
          )}
          <Bar
            label="Position"
            value={time}
            max={duration}
            step={5}
            text={`${formatDuration(time)} of ${formatDuration(duration)}`}
            onChange={seek}
          >
            <span
              style={{
                transform: `scaleX(${duration ? Math.min(1, loaded / duration) : 0})`,
              }}
              className="absolute inset-0 origin-left bg-white/30"
            />
          </Bar>
        </div>

        <div className="flex items-center">
          <PlayerButton
            label={playing ? "Pause (space)" : "Play (space)"}
            onClick={togglePlay}
          >
            <motion.span
              key={String(playing)}
              initial={{ scale: 0.5, rotate: -50 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 16 }}
            >
              {playing ? <Pause {...icon} /> : <Play {...icon} />}
            </motion.span>
          </PlayerButton>
          <PlayerButton
            label="Back 10 seconds (J)"
            onClick={() => skip(-SKIP)}
            className="hidden @xs:grid"
          >
            <Backward10Seconds {...icon} />
          </PlayerButton>
          <PlayerButton
            label="Forward 10 seconds (L)"
            onClick={() => skip(SKIP)}
            className="hidden @xs:grid"
          >
            <Forward10Seconds {...icon} />
          </PlayerButton>
          <div className="group/sound hidden items-center @3xs:flex">
            <PlayerButton
              label={silent ? "Turn sound on (M)" : "Mute (M)"}
              onClick={toggleMute}
            >
              <VolumeIcon {...icon} />
            </PlayerButton>
            <Bar
              label="Volume"
              value={silent ? 0 : sound.volume}
              max={1}
              step={0.1}
              text={`${Math.round((silent ? 0 : sound.volume) * 100)}%`}
              onChange={(volume) => changeSound({ volume, muted: false })}
              className="w-0 overflow-hidden opacity-0 transition-[width,opacity,margin] duration-300 group-focus-within/sound:mx-2 group-focus-within/sound:w-20 group-focus-within/sound:opacity-100 group-hover/sound:mx-2 group-hover/sound:w-20 group-hover/sound:opacity-100 pointer-coarse:hidden"
            />
          </div>
          <span className="ml-1 hidden text-sm whitespace-nowrap tabular-nums @3xs:inline">
            {formatDuration(time)}
            <span className="text-white/60"> / {formatDuration(duration)}</span>
          </span>

          <div className="ml-auto flex">
            <PlayerButton
              label={`Speed ${speed}×`}
              onClick={changeSpeed}
              className="hidden text-sm font-bold tabular-nums @xs:grid"
            >
              {speed}×
            </PlayerButton>
            {document.pictureInPictureEnabled && (
              <PlayerButton
                label="Small window"
                onClick={togglePip}
                className="hidden @sm:grid"
              >
                <Pip {...icon} />
              </PlayerButton>
            )}
            <PlayerButton
              label={full ? "Leave full screen (F)" : "Full screen (F)"}
              onClick={toggleFull}
            >
              {full ? <Minimize {...icon} /> : <Maximize {...icon} />}
            </PlayerButton>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
