"use client";

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Moon, Sun } from "reicon-react";

type Theme = "light" | "dark";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

function getTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  const apply = () =>
    flushSync(() => {
      document.documentElement.dataset.theme = theme;
    });
  if (document.startViewTransition) {
    // The theme still changes when the browser cancels the animation.
    document.startViewTransition(apply).ready.catch(() => {});
  } else apply();

  try {
    localStorage.setItem("theme", theme);
  } catch {
    // Storage can be blocked. The theme still applies to this visit.
  }
}

/** The server cannot know the theme, so it is null until hydration. */
export function useTheme() {
  return useSyncExternalStore<Theme | null>(subscribe, getTheme, () => null);
}

export function ThemeToggle({
  className = "grid size-11 place-items-center",
  children,
}: {
  className?: string;
  /** Gets the name of the theme the button switches to. */
  children?: (next: Theme) => React.ReactNode;
}) {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  const Icon = theme === "dark" ? Sun : Moon;

  return (
    <button
      type="button"
      aria-label={theme ? `Switch to ${next} theme` : "Switch theme"}
      onClick={() => setTheme(next)}
      className={`${className} rounded-control transition-colors hover:bg-raised active:scale-95`}
    >
      <AnimatePresence mode="wait" initial={false}>
        {theme && (
          <motion.span
            key={theme}
            initial={{ opacity: 0, rotate: -60, scale: 0.6 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 60, scale: 0.6 }}
            transition={{ duration: 0.16 }}
            className="size-5.5 shrink-0"
          >
            <Icon size={22} weight="Filled" aria-hidden />
          </motion.span>
        )}
      </AnimatePresence>
      {children?.(next)}
    </button>
  );
}
