"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { motion, MotionConfig, useAnimationControls } from "framer-motion";
import { ApertureMark, useShutter } from "@/components/aperture";
import { primaryButton } from "@/components/modal";
import { ThemeToggle } from "@/components/theme-toggle";
import { noteActivity } from "@/lib/activity";
import { request } from "@/lib/request";

export default function UnlockPage() {
  const router = useRouter();
  const shutter = useShutter();
  const shake = useAnimationControls();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const unlocked = useRef(false);

  // This page unmounts once the library is ready behind the closed blades.
  useEffect(
    () => () => {
      if (unlocked.current) void shutter.open();
    },
    [shutter],
  );

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    setChecking(true);
    setError("");
    try {
      await request("/api/session", "POST", { password });
      noteActivity();
      await shutter.close();
      unlocked.current = true;
      setPassword("");
      startNavigation(() => router.replace("/"));
    } catch (problem) {
      setError((problem as Error).message);
      setPassword("");
      void shake.start({
        x: [0, -10, 9, -6, 4, 0],
        transition: { duration: 0.4 },
      });
    }
    setChecking(false);
  }

  return (
    <MotionConfig reducedMotion="user">
      <main className="grid flex-1 place-items-center p-6">
        <motion.form
          animate={shake}
          onSubmit={unlock}
          className="w-full max-w-80"
        >
          {/* The blades open a little with every character. */}
          <ApertureMark
            open={password ? Math.min(0.85, 0.2 + password.length * 0.07) : 0}
            className="mb-8 size-28 rounded-panel"
          />
          <h1 className="mb-6 text-3xl font-extrabold">Appy is locked</h1>
          <label htmlFor="password" className="mb-1.5 block text-muted">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-describedby="unlock-error"
            className="h-12 w-full rounded-control bg-raised px-3.5 text-base"
          />
          <p
            id="unlock-error"
            role="alert"
            className="min-h-6 pt-1.5 text-danger"
          >
            {error}
          </p>
          <button
            type="submit"
            disabled={checking || navigating || !password}
            className={`${primaryButton} mt-2 w-full`}
          >
            Unlock
          </button>
        </motion.form>
      </main>
      <div className="fixed top-[max(0.5rem,env(safe-area-inset-top))] right-2">
        <ThemeToggle />
      </div>
    </MotionConfig>
  );
}
