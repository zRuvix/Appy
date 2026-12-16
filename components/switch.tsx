"use client";

import { motion } from "framer-motion";

/** An on/off switch with the app's soft corners. */
export function Switch({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="grid h-11 shrink-0 place-items-center"
    >
      <span
        className={`flex h-8 w-14 items-center rounded-control p-1 transition-colors duration-200 ${
          on ? "justify-end bg-film" : "justify-start bg-foreground/25"
        }`}
      >
        <motion.span
          layout="position"
          transition={{ type: "spring", stiffness: 600, damping: 32 }}
          className={`size-6 rounded-md ${on ? "bg-ink" : "bg-background"}`}
        />
      </span>
    </button>
  );
}
