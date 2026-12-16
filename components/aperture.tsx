"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { animate } from "framer-motion";
import { prefersCalm } from "@/lib/preferences";

const SHADES = ["#1a1917", "#24221f", "#1e1d1a", "#2a2824", "#171614", "#211f1c"];

function point(degrees: number, distance: number) {
  const radians = (degrees * Math.PI) / 180;
  return [Math.cos(radians), Math.sin(radians)].map((n) =>
    Number((n * distance).toFixed(3)),
  );
}

/*
 * Six wedges that meet in the middle. Moving each one out along its own angle
 * opens a hexagon, the way shutter blades do in a lens.
 */
const BLADES = SHADES.map((fill, index) => {
  const angle = index * 60;
  const [x1, y1] = point(angle + 60, 600);
  const [x2, y2] = point(angle + 120, 600);
  const [dx, dy] = point(angle, 1);
  return { fill, path: `M0 0L${x1} ${y1}L${x2} ${y2}Z`, dx, dy };
});

function Blades({ open }: { open: number }) {
  return (
    <g transform={`rotate(${open * 0.35})`}>
      {BLADES.map(({ path, dx, dy, fill }) => (
        <path
          key={path}
          d={path}
          fill={fill}
          stroke="#4b463c"
          strokeWidth={0.5}
          transform={`translate(${dx * open} ${dy * open})`}
        />
      ))}
    </g>
  );
}

function useSpringValue(target: number) {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const controls = animate(current.current, target, {
      type: "spring",
      stiffness: 260,
      damping: 20,
      onUpdate(next) {
        current.current = next;
        setValue(next);
      },
    });
    return () => controls.stop();
  }, [target]);
  return value;
}

/** The app mark. `open` goes from 0, shut, to 1, wide open. */
export function ApertureMark({
  open,
  className,
}: {
  open: number;
  className?: string;
}) {
  const value = useSpringValue(open * 70);
  return (
    <svg viewBox="-60 -60 120 120" aria-hidden className={className}>
      <rect x="-60" y="-60" width="120" height="120" className="fill-film" />
      <Blades open={Math.max(0, value)} />
    </svg>
  );
}

const OPEN = 190;

type Shutter = {
  /** Closes the blades over the whole screen. */
  close: () => Promise<void>;
  /** Opens them to show what is behind. */
  open: () => Promise<void>;
};

const ShutterContext = createContext<Shutter | null>(null);

export function useShutter() {
  const shutter = useContext(ShutterContext);
  if (!shutter) throw new Error("useShutter needs ShutterProvider.");
  return shutter;
}

export function ShutterProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);

  const shutter = useMemo<Shutter>(() => {
    async function move(from: number, to: number, duration: number) {
      if (!prefersCalm()) {
        await animate(from, to, {
          duration,
          ease: [0.65, 0, 0.25, 1],
          onUpdate: setOpen,
        });
      }
      setOpen(to === 0 ? 0 : null);
    }
    return {
      close: () => move(OPEN, 0, 0.42),
      open: () => move(0, OPEN, 0.95),
    };
  }, []);

  return (
    <ShutterContext value={shutter}>
      {children}
      {open !== null && (
        <svg
          viewBox="-100 -100 200 200"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden
          className="fixed inset-0 z-100 size-full"
        >
          <Blades open={open} />
        </svg>
      )}
    </ShutterContext>
  );
}
