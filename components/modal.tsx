"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

export const primaryButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-control bg-film px-5 font-bold text-ink transition-[filter,scale] hover:brightness-105 active:scale-97";
export const quietButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-control bg-raised px-5 font-bold transition-[filter,scale] hover:brightness-95 active:scale-97 dark:hover:brightness-125";
const dangerButton =
  "inline-flex h-11 items-center justify-center rounded-control bg-danger px-5 font-bold text-background transition-[filter,scale] hover:brightness-110 active:scale-97";

/** A dialog. Render it to open it, and stop rendering it to close it. */
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <motion.dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // Clicks on the backdrop report the dialog itself as the target.
        if (event.target === event.currentTarget) onClose();
      }}
      initial={{ opacity: 0, y: 28, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 32 }}
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-panel bg-background p-0 text-foreground"
    >
      <div className="p-5">
        <h2 className="mb-4 text-xl font-bold">{title}</h2>
        {children}
      </div>
    </motion.dialog>
  );
}

export function ConfirmModal({
  title,
  text,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-5 text-muted">{text}</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={quietButton}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className={dangerButton}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function NameModal({
  title,
  label = "Album name",
  initialName = "",
  saveLabel,
  onSave,
  onClose,
}: {
  title: string;
  label?: string;
  initialName?: string;
  saveLabel: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await onSave(name.trim());
      onClose();
    } catch (problem) {
      setError((problem as Error).message);
      setSaving(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={save}>
        <label htmlFor="name" className="mb-1.5 block text-muted">
          {label}
        </label>
        <input
          id="name"
          autoFocus
          required
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-12 w-full rounded-control bg-raised px-3.5 text-base"
        />
        {error && <p className="mt-2 text-danger">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={quietButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className={primaryButton}
          >
            {saveLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
