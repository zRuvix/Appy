"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Download } from "reicon-react";
import { formatBytes } from "@/lib/format";
import { changeSettings, library } from "@/lib/library-store";
import { useStore } from "@/lib/store";
import { ChoiceRow, Row, rowButton, Section } from "./parts";

const TRASH_DAYS = [
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
  { value: 0, label: "Never" },
];

function Usage() {
  const { photos } = useStore(library);
  const parts = useMemo(() => {
    const kept = photos.filter((photo) => !photo.trashedAt);
    return [
      {
        name: "Photos",
        color: "bg-film",
        items: kept.filter((photo) => photo.kind === "image"),
      },
      {
        name: "Videos",
        color: "bg-foreground",
        items: kept.filter((photo) => photo.kind === "video"),
      },
      {
        name: "Trash",
        color: "bg-muted",
        items: photos.filter((photo) => photo.trashedAt),
      },
    ].map((part) => ({
      ...part,
      bytes: part.items.reduce((sum, photo) => sum + photo.size, 0),
    }));
  }, [photos]);
  const total = parts.reduce((sum, part) => sum + part.bytes, 0);

  return (
    <div className="py-4">
      <p className="font-semibold">{formatBytes(total)} of originals</p>
      {total > 0 && (
        <div
          aria-hidden
          className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded-sm"
        >
          {parts.map(
            (part) =>
              part.bytes > 0 && (
                <span
                  key={part.name}
                  style={{ flexGrow: part.bytes }}
                  className={`min-w-1 ${part.color}`}
                />
              ),
          )}
        </div>
      )}
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {parts.map((part) => (
          <li key={part.name} className="flex items-center gap-2">
            <span className={`size-3 rounded-sm ${part.color}`} />
            {part.name}
            <span className="text-muted tabular-nums">
              {part.items.length.toLocaleString()}, {formatBytes(part.bytes)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StorageSection() {
  const { photos, settings, space } = useStore(library);
  const inTrash = photos.some((photo) => photo.trashedAt);

  return (
    <Section title="Storage">
      <Usage />
      {space && (
        <Row
          title={`${formatBytes(space.free)} free`}
          text={`Your server's disk holds ${formatBytes(space.total)} in total.`}
        />
      )}
      <ChoiceRow
        title="Empty the trash after"
        text={
          settings.trashDays
            ? "Older items in the trash are deleted for good."
            : "Items stay in the trash until you delete them."
        }
        options={TRASH_DAYS}
        value={settings.trashDays}
        onChange={(trashDays) => void changeSettings({ trashDays })}
      />
      {inTrash && (
        <Row title="Free up space" text="Empty the trash to delete for good.">
          <Link href="/trash" className={rowButton}>
            Open trash
          </Link>
        </Row>
      )}
      <Row
        title="Backup"
        text="One file with every original, album, name and setting. Keep it somewhere other than your server."
      >
        {photos.length > 0 && (
          <a href="/api/backup" download className={rowButton}>
            <Download size={20} weight="Filled" aria-hidden /> Download
          </a>
        )}
      </Row>
    </Section>
  );
}
