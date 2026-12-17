"use client";

import { useState } from "react";
import { Check } from "reicon-react";
import { ConfirmModal } from "@/components/modal";
import { PageHeader } from "@/components/page-parts";
import { AboutSection } from "@/components/settings/about";
import { DevicesSection } from "@/components/settings/devices";
import {
  ChoiceRow,
  Inset,
  Row,
  rowButton,
  Section,
  SettingSwitch,
  SwitchRow,
} from "@/components/settings/parts";
import { SecuritySection } from "@/components/settings/security";
import { StorageSection } from "@/components/settings/storage";
import { setTheme, useTheme } from "@/components/theme-toggle";
import { TileSizeControl } from "@/components/tile-size-control";
import { retryScan } from "@/lib/face-scanner";
import { deleteFaceData, faces, setFacesEnabled } from "@/lib/faces-store";
import { countItems } from "@/lib/format";
import { changeSettings, library } from "@/lib/library-store";
import { nudityCheck, retryNudityCheck } from "@/lib/nudity";
import {
  accent,
  ACCENTS,
  calmMotion,
  setAccent,
  setCalmMotion,
  setUploadsAtOnce,
  sidebarCollapsed,
  toggleSidebar,
  UPLOADS_AT_ONCE,
  uploadsAtOnce,
} from "@/lib/preferences";
import { isSensitive } from "@/lib/sensitive";
import { useStore } from "@/lib/store";
import type { Sensitivity } from "@/lib/types";

function AccentPicker() {
  const chosen = useStore(accent);
  return (
    <div role="group" aria-label="Accent colour" className="flex gap-2">
      {ACCENTS.map(({ value, label, color }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={value === chosen}
          title={label}
          onClick={() => setAccent(value)}
          style={{ backgroundColor: color }}
          className="grid size-10 place-items-center rounded-control text-ink transition-[scale] hover:scale-108 active:scale-92"
        >
          {value === chosen && <Check size={20} weight="Filled" aria-hidden />}
        </button>
      ))}
    </div>
  );
}

function LookSection() {
  return (
    <Section title="Look">
      <ChoiceRow
        title="Theme"
        options={[
          { value: "light", label: "Cream" },
          { value: "dark", label: "Black" },
        ]}
        value={useTheme() ?? ""}
        onChange={(next) => next && setTheme(next as "light" | "dark")}
      />
      <Row title="Accent colour">
        <AccentPicker />
      </Row>
      <Row title="Photo size">
        <Inset>
          <TileSizeControl />
        </Inset>
      </Row>
      <div className="hidden md:block">
        <SwitchRow
          title="Narrow sidebar"
          text="Shows icons without their names."
          on={useStore(sidebarCollapsed)}
          onChange={toggleSidebar}
        />
      </div>
      <SwitchRow
        title="Less motion"
        text="Turns off flying photos, the shutter and other movement."
        on={useStore(calmMotion)}
        onChange={setCalmMotion}
      />
      <SettingSwitch
        name="clock24"
        title="24-hour clock"
        text="18:30, not 6:30 PM."
      />
    </Section>
  );
}

function ViewingSection() {
  const { settings } = useStore(library);
  return (
    <Section title="Photos and videos">
      <SettingSwitch
        name="showMemories"
        title="Memories"
        text="Shows photos from this week in earlier years."
      />
      <ChoiceRow
        title="Slideshow speed"
        text="How long each photo stays."
        options={[3, 5, 8, 12].map((value) => ({
          value,
          label: `${value} s`,
        }))}
        value={settings.slideSeconds}
        onChange={(slideSeconds) => void changeSettings({ slideSeconds })}
      />
      <SettingSwitch name="autoplayVideos" title="Play videos when opened" />
      <SettingSwitch
        name="loopVideos"
        title="Repeat videos"
        text="Starts again at the end, except in a slideshow."
      />
      <ChoiceRow
        title="Uploads at once"
        text="Choose 1 on a slow connection. Applies to this device."
        options={UPLOADS_AT_ONCE.map((value) => ({
          value,
          label: String(value),
        }))}
        value={useStore(uploadsAtOnce)}
        onChange={setUploadsAtOnce}
      />
    </Section>
  );
}

const SENSITIVITIES: { value: Sensitivity; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const SENSITIVITY_HELP: Record<Sensitivity, string> = {
  low: "Blurs only what is certainly nudity.",
  medium: "Blurs nudity, and leaves swimwear and revealing clothes.",
  high: "Also blurs underwear, swimwear and revealing clothes.",
};

function NuditySection() {
  const { photos, settings } = useStore(library);
  const check = useStore(nudityCheck);
  const blurred = photos.filter(
    (photo) => !photo.trashedAt && isSensitive(photo, settings),
  ).length;

  let status: string = `${countItems(blurred)} blurred now.`;
  if (check && !check.error) {
    status = `Checking photos, ${check.done} of ${check.total}.`;
  }

  return (
    <Section title="Nudity">
      <SwitchRow
        title="Allow nudity"
        text={
          settings.blurNudity
            ? "Off. Nudity is blurred until you choose to see it. Photos are checked on your device."
            : "On. Nothing is checked, and only photos you blurred yourself stay blurred."
        }
        on={!settings.blurNudity}
        onChange={(allow) => void changeSettings({ blurNudity: !allow })}
      />
      {settings.blurNudity && (
        <>
          <ChoiceRow
            title="Sensitivity"
            text={SENSITIVITY_HELP[settings.sensitivity]}
            options={SENSITIVITIES}
            value={settings.sensitivity}
            onChange={(sensitivity) => void changeSettings({ sensitivity })}
          />
          <Row
            title={check?.error ?? status}
            text="Wrong about a photo? Open its details to change it."
          >
            {check?.error && (
              <button
                type="button"
                onClick={retryNudityCheck}
                className={rowButton}
              >
                Try again
              </button>
            )}
          </Row>
        </>
      )}
    </Section>
  );
}

function PeopleSection() {
  const { enabled, status, people } = useStore(faces);
  const [deleting, setDeleting] = useState(false);
  if (status !== "ready") return null;
  return (
    <Section title="People">
      <SwitchRow
        title="Group photos by face"
        text="Faces are found on your device as you upload."
        on={enabled}
        onChange={(on) => {
          void setFacesEnabled(on);
          if (on) retryScan();
        }}
      />
      {people.length > 0 && (
        <Row title="Face data" text="Names and groups. Your photos stay.">
          <button
            type="button"
            onClick={() => setDeleting(true)}
            className={rowButton}
          >
            Delete face data
          </button>
        </Row>
      )}
      {deleting && (
        <ConfirmModal
          title="Delete all face data?"
          text="Every name and group is deleted from your server, and face grouping is turned off. Your photos stay. This cannot be undone."
          confirmLabel="Delete face data"
          onConfirm={() => void deleteFaceData()}
          onClose={() => setDeleting(false)}
        />
      )}
    </Section>
  );
}

const SHORTCUTS = [
  ["Narrow or wide sidebar", "Ctrl B"],
  ["Previous or next photo", "← →"],
  ["Photo details", "I"],
  ["Close a photo", "Esc"],
  ["Start or stop a slideshow", "Space"],
  ["Play or pause a video", "Space"],
  ["Skip 10 seconds in a video", "J L"],
  ["Mute a video", "M"],
  ["Video in full screen", "F"],
];

function ShortcutsSection() {
  return (
    <Section title="Keyboard shortcuts">
      <dl className="grid gap-x-8 gap-y-2 py-4 sm:grid-cols-2">
        {SHORTCUTS.map(([name, keys]) => (
          <div key={name} className="flex items-center justify-between gap-3">
            <dt>{name}</dt>
            <dd className="flex shrink-0 gap-1">
              {keys.split(" ").map((key) => (
                <kbd
                  key={key}
                  className="grid h-7 min-w-7 place-items-center rounded-md bg-background px-2 font-sans text-sm font-bold"
                >
                  {key}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export default function SettingsPage() {
  const { status, error } = useStore(library);

  return (
    <div className="mx-auto max-w-2xl pb-4">
      <PageHeader title="Settings" />
      {status === "failed" && <p className="mt-8">{error}</p>}
      {status === "ready" && (
        <>
          <LookSection />
          <ViewingSection />
          <NuditySection />
          <PeopleSection />
          <StorageSection />
          <SecuritySection />
          <DevicesSection />
          <ShortcutsSection />
          <AboutSection />
        </>
      )}
    </div>
  );
}
