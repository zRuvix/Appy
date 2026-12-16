"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "framer-motion";
import { FaceCrop } from "@/components/face-crop";
import { primaryButton, quietButton } from "@/components/modal";
import { centered, EmptyState, PageHeader } from "@/components/page-parts";
import { retryScan, scan } from "@/lib/face-scanner";
import {
  faces,
  loadFaces,
  setFacesEnabled,
  toSummary,
  usePeople,
} from "@/lib/faces-store";
import { countItems } from "@/lib/format";
import { library } from "@/lib/library-store";
import { snapshot, type PersonSummary } from "@/lib/people-snapshot";
import { useStore } from "@/lib/store";

function PersonCard({ person }: { person: PersonSummary }) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 340, damping: 24 }}
      className="min-w-0"
    >
      <Link
        href={`/people/view?id=${person.id}`}
        className="group block rounded-panel text-center"
      >
        <span className="block rounded-full ring-film transition-[box-shadow,scale] duration-300 ease-out group-hover:scale-104 group-hover:ring-4 group-focus-visible:ring-4 group-active:scale-96 motion-reduce:transition-none">
          <FaceCrop {...person.cover} pixels={280} />
        </span>
        <span
          className={`mt-2 block truncate ${person.name ? "font-bold" : "text-muted"}`}
        >
          {person.name || "Add a name"}
        </span>
        <span className="block text-sm text-muted">
          {countItems(person.count)}
        </span>
      </Link>
    </motion.li>
  );
}

function PeopleGrid({ people }: { people: PersonSummary[] }) {
  return (
    <ul className="mt-5 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] sm:gap-x-6">
      {people.map((person) => (
        <PersonCard key={person.id} person={person} />
      ))}
    </ul>
  );
}

/** A quiet note while new photos are added. It asks for nothing. */
function ScanStatus() {
  const state = useStore(scan);
  if (!state) return null;
  if (state.error) {
    return (
      <div className="flex items-center gap-3">
        <p role="alert">{state.error}</p>
        <button type="button" onClick={retryScan} className={quietButton}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <p className="text-muted tabular-nums">
      Adding faces, {state.done} of {state.total} photos
    </p>
  );
}

export default function PeoplePage() {
  const { enabled, status } = useStore(faces);
  const scanning = useStore(scan);
  const ready = useStore(library).status === "ready" && status === "ready";
  const everyone = usePeople();
  const [extra, setExtra] = useState<"once" | "hidden" | null>(null);

  const visible = everyone.filter(({ person }) => !person.hidden);
  const known = visible.filter(
    ({ person, photos }) => person.name || photos.length > 1,
  );
  // Passers-by can fill up a large library, so they then wait to the side.
  const tidy = known.length >= 12;
  const once = tidy ? visible.filter((group) => !known.includes(group)) : [];
  const hidden = everyone.filter(({ person }) => person.hidden);
  const saved = useStore(snapshot);
  const main = ready ? (tidy ? known : visible).map(toSummary) : saved;
  const extras = extra === "once" ? once : extra === "hidden" ? hidden : [];
  const toggle = (which: "once" | "hidden") =>
    setExtra((open) => (open === which ? null : which));

  return (
    <>
      <PageHeader title="People">
        <ScanStatus />
      </PageHeader>

      {status === "failed" && (
        <div className={centered}>
          <p className="mb-4 text-lg">Your people could not be loaded.</p>
          <button
            type="button"
            onClick={() => void loadFaces()}
            className={quietButton}
          >
            Try again
          </button>
        </div>
      )}

      {ready && !enabled && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-panel bg-raised p-4">
          <p>Face grouping is off. New photos are not added to people.</p>
          <button
            type="button"
            onClick={() => {
              void setFacesEnabled(true);
              retryScan();
            }}
            className={primaryButton}
          >
            Turn on
          </button>
        </div>
      )}

      <PeopleGrid people={main} />

      {ready && enabled && !scanning && everyone.length === 0 && (
        <EmptyState
          title="No people yet"
          text="Upload photos with people in them, and their faces show up here."
          uploadHref="/upload"
        />
      )}

      {(once.length > 0 || hidden.length > 0) && (
        <div className="mt-8 flex flex-wrap gap-2">
          {once.length > 0 && (
            <button
              type="button"
              aria-expanded={extra === "once"}
              onClick={() => toggle("once")}
              className={quietButton}
            >
              Seen once ({once.length})
            </button>
          )}
          {hidden.length > 0 && (
            <button
              type="button"
              aria-expanded={extra === "hidden"}
              onClick={() => toggle("hidden")}
              className={quietButton}
            >
              Hidden ({hidden.length})
            </button>
          )}
        </div>
      )}
      {extras.length > 0 && <PeopleGrid people={extras.map(toSummary)} />}

    </>
  );
}
