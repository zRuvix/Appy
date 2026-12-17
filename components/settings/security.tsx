"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { changeSettings, library } from "@/lib/library-store";
import { hasHiddenPin } from "@/lib/hidden";
import { lock, openLockPage } from "@/lib/lock";
import {
  autoLock,
  hiddenInMenu,
  setAutoLock,
  setHiddenInMenu,
} from "@/lib/preferences";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";
import { LockButton } from "../lock-button";
import { PinForm } from "../hidden-pin";
import { ConfirmModal, Modal } from "../modal";
import { ChoiceRow, Row, rowButton, Section, SwitchRow } from "./parts";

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
  const showHidden = useStore(hiddenInMenu);
  const [pinSet, setPinSet] = useState<boolean | null>(null);
  const [settingPin, setSettingPin] = useState(false);
  useEffect(() => {
    hasHiddenPin().then(setPinSet, () => setPinSet(null));
  }, []);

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
        title="Hidden PIN"
        text={
          pinSet
            ? "Opens Hidden. Forgot it? Set a new one here."
            : "Set one to start moving photos into Hidden."
        }
      >
        {pinSet !== null && (
          <button
            type="button"
            onClick={() => setSettingPin(true)}
            className={rowButton}
          >
            {pinSet ? "Change PIN" : "Set PIN"}
          </button>
        )}
      </Row>
      <SwitchRow
        title="Show Hidden in the menu"
        text="Off, it opens from here instead. Applies to this device."
        on={showHidden}
        onChange={setHiddenInMenu}
      />
      {!showHidden && (
        <Row title="Open Hidden">
          <Link href="/hidden" className={rowButton}>
            Open
          </Link>
        </Row>
      )}
      <Row
        title="Change the password"
        text="Set a new APP_PASSWORD in the .env file on your server, then restart Appy."
      />
      {settingPin && (
        <Modal
          title={pinSet ? "Change the Hidden PIN" : "Set a Hidden PIN"}
          onClose={() => setSettingPin(false)}
        >
          <PinForm
            changing={Boolean(pinSet)}
            onDone={() => {
              setSettingPin(false);
              setPinSet(true);
              showToast(pinSet ? "PIN changed" : "PIN set");
            }}
          />
        </Modal>
      )}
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
