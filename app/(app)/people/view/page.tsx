"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, Edit, Eye, EyeSlash, Users } from "reicon-react";
import { FaceCrop } from "@/components/face-crop";
import { Gallery } from "@/components/gallery";
import { NameModal } from "@/components/modal";
import { EmptyState, PageHeader } from "@/components/page-parts";
import { MergePicker } from "@/components/person-picker";
import { personResolver } from "@/lib/face-groups";
import { assignFaces, changePeople, faces, usePeople } from "@/lib/faces-store";
import { library } from "@/lib/library-store";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";

const iconButton =
  "grid size-11 place-items-center rounded-control transition-colors hover:bg-raised active:scale-95";

export default function PersonPage() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const state = useStore(faces);
  const ready = useStore(library).status === "ready" && state.status === "ready";
  const [dialog, setDialog] = useState<"name" | "merge" | null>(null);

  // An old link still works after a merge.
  const person = useMemo(
    () => personResolver(state.people)(id),
    [state.people, id],
  );
  const group = usePeople().find((item) => item.person.id === person?.id);

  const back = (
    <Link
      href="/people"
      className="mb-1 -ml-2 inline-flex h-11 items-center gap-2 rounded-control px-2 text-muted hover:text-foreground"
    >
      <ArrowLeft size={20} weight="Filled" aria-hidden /> People
    </Link>
  );

  if (!person || !group) {
    return (
      <>
        {back}
        {ready && (
          <EmptyState
            title="No photos of this person"
            text="Their photos may have been moved to someone else or to the trash."
          />
        )}
      </>
    );
  }

  async function toggleHidden() {
    const hidden = !person!.hidden;
    if (await changePeople([{ id: person!.id, hidden }])) {
      showToast(hidden ? "Hidden from People" : "Shown in People");
    }
  }

  return (
    <>
      {back}
      <PageHeader title={person.name || "No name yet"}>
        <div className="-mr-2 flex">
          <button
            type="button"
            aria-label={person.name ? "Change name" : "Add a name"}
            title={person.name ? "Change name" : "Add a name"}
            onClick={() => setDialog("name")}
            className={iconButton}
          >
            <Edit size={22} weight="Filled" aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Merge with another person"
            title="Merge with another person"
            onClick={() => setDialog("merge")}
            className={iconButton}
          >
            <Users size={22} weight="Filled" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={person.hidden ? "Show in People" : "Hide from People"}
            title={person.hidden ? "Show in People" : "Hide from People"}
            onClick={toggleHidden}
            className={iconButton}
          >
            {person.hidden ? (
              <Eye size={22} weight="Filled" aria-hidden />
            ) : (
              <EyeSlash size={22} weight="Filled" aria-hidden />
            )}
          </button>
        </div>
      </PageHeader>
      <div className="mt-3 size-28">
        <FaceCrop {...group.cover} pixels={224} />
      </div>

      <Gallery
        photos={group.photos}
        mode="person"
        onRemove={async (ids) => {
          const chosen = new Set(ids);
          const refs = group.refs.filter((ref) => chosen.has(ref.photoId));
          if (await assignFaces(refs, null)) {
            showToast(`Removed from ${person.name || "this person"}`);
          }
        }}
        empty={null}
      />

      {dialog === "name" && (
        <NameModal
          title={person.name ? "Change name" : "Who is this?"}
          label="Name"
          initialName={person.name}
          saveLabel="Save name"
          onSave={async (name) => {
            await changePeople([{ id: person.id, name }]);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "merge" && (
        <MergePicker
          person={person}
          onClose={() => setDialog(null)}
          onMerged={(into) => router.replace(`/people/view?id=${into.id}`)}
        />
      )}
    </>
  );
}
