"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus, UserX } from "reicon-react";
import {
  assignFaces,
  changePeople,
  mergePeople,
  newPerson,
  usePeople,
  type PersonGroup,
} from "@/lib/faces-store";
import { countItems } from "@/lib/format";
import { showToast } from "@/lib/toasts";
import type { FaceRef, Person } from "@/lib/types";
import { FaceCrop } from "./face-crop";
import { Modal, NameModal } from "./modal";

const row =
  "flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-1.5 text-left hover:bg-raised";

function PersonList({
  people,
  onPick,
}: {
  people: PersonGroup[];
  onPick: (group: PersonGroup) => void;
}) {
  return people.map((group) => (
    <button
      key={group.person.id}
      type="button"
      onClick={() => onPick(group)}
      className={row}
    >
      <span className="block size-11 shrink-0">
        <FaceCrop {...group.cover} pixels={88} />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold">
          {group.person.name || "No name yet"}
        </span>
        <span className="block text-sm text-muted">
          {countItems(group.photos.length)}
        </span>
      </span>
    </button>
  ));
}

/** Named people first, because those are the likely choices. */
const namedFirst = (people: PersonGroup[], except?: string) =>
  people
    .filter(({ person }) => person.id !== except && !person.hidden)
    .sort(
      (a, b) => Number(Boolean(b.person.name)) - Number(Boolean(a.person.name)),
    );

/** Picks another group that shows the same person. */
export function MergePicker({
  person,
  onClose,
  onMerged,
}: {
  person: Person;
  onClose: () => void;
  onMerged: (into: Person) => void;
}) {
  const others = namedFirst(usePeople(), person.id);
  return (
    <Modal title="Same person as" onClose={onClose}>
      <div className="-mx-3 max-h-96 overflow-y-auto outline-none">
        {others.length === 0 && (
          <p className="px-3 text-muted">There is nobody else to merge with.</p>
        )}
        <PersonList
          people={others}
          onPick={({ person: into }) => {
            onClose();
            void mergePeople(person, into);
            onMerged(into);
          }}
        />
      </div>
    </Modal>
  );
}

/** Names or corrects one face in a photo. */
export function FaceEditor({
  face,
  person,
  onClose,
}: {
  face: FaceRef;
  person?: Person;
  onClose: () => void;
}) {
  const people = namedFirst(usePeople(), person?.id);
  const [naming, setNaming] = useState<"this" | "new" | null>(null);

  if (naming) {
    const renaming = naming === "this" && person;
    return (
      <NameModal
        title={renaming ? "Name this person" : "Someone new"}
        label="Name"
        initialName={renaming ? person.name : ""}
        saveLabel="Save name"
        onSave={async (name) => {
          if (renaming) await changePeople([{ id: person.id, name }]);
          else await assignFaces([face], newPerson(name), true);
        }}
        onClose={onClose}
      />
    );
  }

  return (
    <Modal title={person?.name || "Who is this?"} onClose={onClose}>
      <div className="-mx-3 max-h-96 overflow-y-auto outline-none">
        {person && (
          <>
            <button
              type="button"
              onClick={() => setNaming("this")}
              className={row}
            >
              {person.name ? "Change name" : "Add a name"}
            </button>
            <Link href={`/people/view?id=${person.id}`} onClick={onClose} className={row}>
              See all their photos
            </Link>
            <p className="px-3 pt-4 pb-1 text-sm text-muted">
              Not them? Choose who it is.
            </p>
          </>
        )}
        <button type="button" onClick={() => setNaming("new")} className={row}>
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-raised">
            <Plus size={20} weight="Filled" aria-hidden />
          </span>
          Someone new
        </button>
        {person && (
          <button
            type="button"
            onClick={() => {
              onClose();
              void assignFaces([face], null);
            }}
            className={row}
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-raised">
              <UserX size={20} weight="Filled" aria-hidden />
            </span>
            Nobody I know
          </button>
        )}
        <PersonList
          people={people}
          onPick={async ({ person: chosen }) => {
            onClose();
            if (await assignFaces([face], chosen)) {
              showToast(chosen.name ? `Moved to ${chosen.name}` : "Moved");
            }
          }}
        />
      </div>
    </Modal>
  );
}
