"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useStore } from "@/lib/store";
import { dismissToast, toasts } from "@/lib/toasts";

export function Toaster() {
  const list = useStore(toasts);
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-70 flex flex-col items-center gap-2 md:bottom-6"
    >
      <AnimatePresence>
        {list.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: 24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="pointer-events-auto flex min-h-12 items-center gap-3 rounded-control bg-foreground py-1 pr-1.5 pl-4 text-background shadow-lg"
          >
            <span className="py-2 pr-2.5">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action!.run();
                  dismissToast(toast.id);
                }}
                className="h-9 rounded-md bg-background/15 px-3 font-semibold hover:bg-background/25"
              >
                {toast.action.label}
              </button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
