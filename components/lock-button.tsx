"use client";

import { Lock } from "reicon-react";
import { lock, openLockPage } from "@/lib/lock";
import { showToast } from "@/lib/toasts";
import { useShutter } from "./aperture";

export function LockButton({
  className = "grid size-11 place-items-center",
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const shutter = useShutter();

  async function lockNow() {
    try {
      await lock();
      await shutter.close();
      openLockPage();
    } catch (error) {
      showToast((error as Error).message);
    }
  }

  return (
    <button
      type="button"
      onClick={lockNow}
      aria-label="Lock Appy"
      className={`${className} rounded-control transition-colors hover:bg-raised active:scale-95`}
    >
      <Lock size={22} weight="Filled" aria-hidden className="shrink-0" />
      {children}
    </button>
  );
}
