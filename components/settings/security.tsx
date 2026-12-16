"use client";

import { useState } from "react";
import { changeSettings, library } from "@/lib/library-store";
import { lock, openLockPage } from "@/lib/lock";
import { autoLock, setAutoLock } from "@/lib/preferences";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";
import { LockButton } from "../lock-button";
import { ConfirmModal } from "../modal";
import { ChoiceRow, Row, rowButton, Section } from "./parts";

const AUTO_LOCK = [
  { value: 0, label: "Never" },
  { value: 5, label: "5 min" },
  { value: 15, label: "15 min" },
  { value: 60, label: "1 hour" },
];

const UNLOCK_DAYS = [
  { value: 1, label: "1 day" },
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
];

export function SecuritySection() {
  const { settings } = useStore(library);
  const [confirming, setConfirming] = useState(false);

  async function lockEveryone() {
    try {
      await lock(true);
      openLockPage();
    } catch (error) {
      showToast((error as Error).message);
    }
  }

  return (
    <Section title="Security">
      <ChoiceRow
        title="Lock by itself"
        text="After this long without use, on this device."
        options={AUTO_LOCK}
        value={useStore(autoLock)}
        onChange={setAutoLock}
      />
      <ChoiceRow
        title="Ask for the password every"
        text="Counts from the next time a device is unlocked."
        options={UNLOCK_DAYS}
        value={settings.unlockDays}
        onChange={(unlockDays) => void changeSettings({ unlockDays })}
      />
      <Row title="Lock this device">
        <div className="rounded-control bg-background">
          <LockButton />
        </div>
      </Row>
      <Row
        title="Lock every device"
        text="For when a phone is lost. Each device then needs the password again."
      >
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={rowButton}
        >
          Lock all
        </button>
      </Row>
      <Row
        title="Change the password"
        text="Set a new APP_PASSWORD in the .env file on your server, then restart Appy."
      />
      {confirming && (
        <ConfirmModal
          title="Lock every device?"
          text="All devices are locked right away, including this one. Uploads that are running stop."
          confirmLabel="Lock all"
          onConfirm={() => void lockEveryone()}
          onClose={() => setConfirming(false)}
        />
      )}
    </Section>
  );
}
