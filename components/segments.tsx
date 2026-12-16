"use client";

import { useId } from "react";
import { motion } from "framer-motion";

/** A row of choices with a marker that slides to the chosen one. */
export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-label={label}
      className="flex rounded-control bg-raised p-1"
    >
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={chosen}
            aria-label={option.icon ? option.label : undefined}
            title={option.icon ? option.label : undefined}
            onClick={() => onChange(option.value)}
            className={`relative grid h-9 min-w-10 place-items-center rounded-tile px-3 text-sm font-semibold transition-colors ${
              chosen ? "text-ink" : "text-muted hover:text-foreground"
            }`}
          >
            {chosen && (
              <motion.span
                layoutId={id}
                transition={{ type: "spring", stiffness: 480, damping: 34 }}
                className="absolute inset-0 rounded-tile bg-film"
              />
            )}
            <span className="relative">{option.icon ?? option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
