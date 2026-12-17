"use client";

import { useState } from "react";
import { setHiddenPin } from "@/lib/hidden";
import { primaryButton } from "./modal";

export const field = "h-12 w-full rounded-control bg-raised px-3.5 text-base";
const label = "mb-1.5 block text-muted";

const onlyDigits = (text: string) => text.replace(/\D/g, "").slice(0, 12);

/** Sets or changes the Hidden PIN. Asks for APP_PASSWORD either way. */
export function PinForm({
  changing,
  onDone,
  className = "",
}: {
  changing: boolean;
  onDone: () => void;
  className?: string;
}) {
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pin.length < 4) return setError("Use 4 to 12 digits for the PIN.");
    if (pin !== again) return setError("The two PINs are different.");
    setSaving(true);
    try {
      await setHiddenPin(pin, password);
      onDone();
    } catch (problem) {
      setError((problem as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className={`grid gap-4 ${className}`}>
      <div>
        <label htmlFor="hidden-pin" className={label}>
          {changing ? "New PIN" : "PIN"}
        </label>
        <input
          id="hidden-pin"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          autoFocus
          required
          value={pin}
          onChange={(event) => setPin(onlyDigits(event.target.value))}
          className={field}
        />
      </div>
      <div>
        <label htmlFor="hidden-pin-again" className={label}>
          The same PIN again
        </label>
        <input
          id="hidden-pin-again"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          required
          value={again}
          onChange={(event) => setAgain(onlyDigits(event.target.value))}
          className={field}
        />
      </div>
      <div>
        <label htmlFor="hidden-password" className={label}>
          Appy password
        </label>
        <input
          id="hidden-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-describedby="hidden-pin-error"
          className={field}
        />
        <p
          id="hidden-pin-error"
          role="alert"
          className="min-h-6 pt-1.5 text-danger"
        >
          {error}
        </p>
      </div>
      <button
        type="submit"
        disabled={saving || !pin || !again || !password}
        className={`${primaryButton} w-full`}
      >
        {changing ? "Change PIN" : "Set PIN"}
      </button>
    </form>
  );
}
