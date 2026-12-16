"use client";

import { useMemo, useState } from "react";
import { Gallery } from "@/components/gallery";
import { ConfirmModal, quietButton } from "@/components/modal";
import { EmptyState, PageHeader } from "@/components/page-parts";
import { countItems } from "@/lib/format";
import { deletePhotos, library } from "@/lib/library-store";
import { useStore } from "@/lib/store";

export default function TrashPage() {
  const { photos, settings } = useStore(library);
  const days = settings.trashDays;
  const [confirming, setConfirming] = useState(false);
  const trashed = useMemo(
    () => photos.filter((photo) => photo.trashedAt),
    [photos],
  );

  return (
    <>
      <PageHeader title="Trash">
        {trashed.length > 0 && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className={quietButton}
          >
            Empty trash
          </button>
        )}
      </PageHeader>
      {trashed.length > 0 && (
        <p className="mt-2 text-muted">
          {days
            ? `Items are deleted forever after ${days} days here.`
            : "Items stay here until you delete them."}
        </p>
      )}
      <Gallery
        photos={trashed}
        mode="trash"
        empty={
          <EmptyState
            title="Trash is empty"
            text={
              days
                ? `Deleted items wait here for ${days} days, so you can restore them.`
                : "Deleted items wait here, so you can restore them."
            }
          />
        }
      />
      {confirming && (
        <ConfirmModal
          title="Empty trash?"
          text={`${countItems(trashed.length)} will be deleted from your server. This cannot be undone.`}
          confirmLabel="Empty trash"
          onConfirm={() => void deletePhotos(trashed.map(({ id }) => id))}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  );
}
