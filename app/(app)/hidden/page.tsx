"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useAnimationControls } from "framer-motion";
import { EyeSlash, Lock } from "reicon-react";
import { Gallery } from "@/components/gallery";
import { field, PinForm } from "@/components/hidden-pin";
import { primaryButton, quietButton } from "@/components/modal";
import { EmptyState, PageHeader } from "@/components/page-parts";
import { TileSizeControl } from "@/components/tile-size-control";
import { closeHidden, hidden, loadHidden, openHidden } from "@/lib/hidden";
import { useStore } from "@/lib/store";

function PinEntry() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const shake = useAnimationControls();
  const input = useRef<HTMLInputElement>(null);

  async function open(event: React.FormEvent) {
    event.preventDefault();
    setChecking(true);
    try {
      await openHidden(pin);
    } catch (problem) {
      setError((problem as Error).message);
      setPin("");
      setChecking(false);
      input.current?.focus();
      void shake.start({
        x: [0, -10, 10, -6, 6, 0],
        transition: { duration: 0.35 },
      });
    }
  }

  return (
    <motion.form
      animate={shake}
      onSubmit={open}
      className="mx-auto mt-16 w-full max-w-80"
    >
      <span className="mb-6 grid size-16 place-items-center rounded-panel bg-raised">
        <EyeSlash size={30} weight="Filled" aria-hidden />
      </span>
      <h2 className="mb-6 text-2xl font-bold">Enter your PIN</h2>
      <label htmlFor="hidden-open-pin" className="sr-only">
        PIN
      </label>
      <input
        ref={input}
        id="hidden-open-pin"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        required
        value={pin}
        onChange={(event) =>
          setPin(event.target.value.replace(/\D/g, "").slice(0, 12))
        }
        aria-describedby="hidden-open-error"
        className={`${field} text-center text-2xl tracking-[0.4em]`}
      />
      <p
        id="hidden-open-error"
        role="alert"
        className="min-h-6 pt-1.5 text-danger"
      >
        {error}
      </p>
      <button
        type="submit"
        disabled={checking || pin.length < 4}
        className={`${primaryButton} mt-2 w-full`}
      >
        Open
      </button>
      <p className="mt-6 text-sm text-muted">
        Forgot it? Set a new one in Settings with the Appy password.
      </p>
    </motion.form>
  );
}

function Setup() {
  return (
    <div className="mx-auto mt-10 w-full max-w-80">
      <h2 className="text-2xl font-bold">Set a PIN for Hidden</h2>
      <p className="mt-2 mb-6 text-muted">
        Hidden photos stay out of Photos, albums, People and search. They only
        open with this PIN, on one device at a time.
      </p>
      <PinForm changing={false} onDone={() => void loadHidden()} />
    </div>
  );
}

export default function HiddenPage() {
  const { status, photos, error } = useStore(hidden);
  const shown = photos.filter((photo) => !photo.trashedAt);

  useEffect(() => {
    void loadHidden();
    // Closes when leaving the page or the app, so it never stays open.
    const onHide = () => closeHidden();
    const onVisible = () => {
      if (document.visibilityState === "visible") void loadHidden();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisible);
      closeHidden();
    };
  }, []);

  return (
    <>
      <PageHeader title="Hidden">
        {status === "open" && (
          <div className="flex items-center gap-2">
            {shown.length > 0 && <TileSizeControl />}
            <button
              type="button"
              onClick={closeAndLock}
              className={quietButton}
            >
              <Lock size={20} weight="Filled" aria-hidden />
              Lock
            </button>
          </div>
        )}
      </PageHeader>
      {status === "failed" && (
        <div className="mt-8">
          <p className="mb-4">{error}</p>
          <button
            type="button"
            onClick={() => void loadHidden()}
            className={quietButton}
          >
            Try again
          </button>
        </div>
      )}
      {status === "setup" && <Setup />}
      {status === "locked" && <PinEntry />}
      {status === "open" && (
        <Gallery
          photos={shown}
          mode="hidden"
          empty={
            <EmptyState
              title="Nothing hidden"
              text="Select photos anywhere in Appy and choose Move to Hidden."
            />
          }
        />
      )}
    </>
  );
}

function closeAndLock() {
  closeHidden();
  hidden.set({ status: "locked", photos: [] });
}
