"use client";

import { useCallback, useEffect, useState } from "react";
import { Laptop, Mobile, Tablet } from "reicon-react";
import { formatLastSeen } from "@/lib/format";
import { openLockPage } from "@/lib/lock";
import { clearSnapshot } from "@/lib/people-snapshot";
import { request } from "@/lib/request";
import { showToast } from "@/lib/toasts";
import type { DeviceSession } from "@/lib/types";
import { ConfirmModal } from "../modal";
import { Row, rowButton, Section } from "./parts";

const ICONS = {
  app: Mobile,
  phone: Mobile,
  tablet: Tablet,
  computer: Laptop,
} as const;

/** "Pixel 8" for the app, "Chrome on Windows" for a browser. */
function deviceName(session: DeviceSession) {
  return session.kind === "app"
    ? session.name
    : `${session.name} on ${session.system}`;
}

function deviceText(session: DeviceSession) {
  const parts = [
    session.current ? "This device" : formatLastSeen(session.lastSeen),
  ];
  if (session.kind === "app") {
    parts.unshift(
      session.appVersion
        ? `Appy app ${session.appVersion}, ${session.system}`
        : `Appy app, ${session.system}`,
    );
  }
  if (session.address) parts.push(session.address);
  return parts.join(" · ");
}

function DeviceRow({
  session,
  onLock,
}: {
  session: DeviceSession;
  onLock: () => void;
}) {
  const Icon = ICONS[session.kind] ?? Laptop;
  const unlocked = new Date(session.createdAt * 1000).toLocaleDateString("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return (
    <div className="flex min-h-16 items-center gap-4 py-3">
      <span
        aria-hidden
        className="grid size-11 shrink-0 place-items-center rounded-control bg-background"
      >
        <Icon size={22} weight="Filled" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-semibold">
          <span className="truncate">{deviceName(session)}</span>
          {session.kind === "app" && (
            <span className="shrink-0 rounded-md bg-film px-1.5 text-xs font-bold text-ink">
              App
            </span>
          )}
        </p>
        <p className="text-sm text-muted" title={`Unlocked ${unlocked}`}>
          {deviceText(session)}
        </p>
      </div>
      <button type="button" onClick={onLock} className={rowButton}>
        Lock
      </button>
    </div>
  );
}

/** Every unlocked device, so a lost phone can be locked on its own. */
export function DevicesSection() {
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);
  const [error, setError] = useState("");
  const [locking, setLocking] = useState<DeviceSession | null>(null);

  const load = useCallback(() => {
    request<{ sessions: DeviceSession[] }>("/api/sessions").then(
      (answer) => {
        setSessions(answer.sessions);
        setError("");
      },
      (problem: Error) => setError(problem.message),
    );
  }, []);
  useEffect(load, [load]);

  async function lockDevice(session: DeviceSession) {
    try {
      await request(`/api/sessions/${session.id}`, "DELETE");
      if (session.current) {
        clearSnapshot();
        openLockPage();
        return;
      }
      setSessions(
        (list) => list?.filter((item) => item.id !== session.id) ?? null,
      );
      showToast(`${deviceName(session)} is locked.`);
    } catch (problem) {
      showToast((problem as Error).message);
      load();
    }
  }

  return (
    <Section title="Devices" id="devices">
      {error && (
        <Row title={error}>
          <button type="button" onClick={load} className={rowButton}>
            Try again
          </button>
        </Row>
      )}
      {!error && !sessions && <Row title="Loading devices…" />}
      {sessions?.map((session) => (
        <DeviceRow
          key={session.id}
          session={session}
          onLock={() => setLocking(session)}
        />
      ))}
      {locking && (
        <ConfirmModal
          title={`Lock ${deviceName(locking)}?`}
          text={
            locking.current
              ? "This device is locked right away and needs the password again."
              : "It is locked right away and needs the password again. Your photos stay."
          }
          confirmLabel="Lock"
          onConfirm={() => void lockDevice(locking)}
          onClose={() => setLocking(null)}
        />
      )}
    </Section>
  );
}
