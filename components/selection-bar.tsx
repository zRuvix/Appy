"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Album as AlbumIcon,
  Download,
  Eye,
  EyeSlash,
  FolderMove,
  FolderRemove,
  GalleryRemove,
  Heart,
  Trash,
  Undo,
  UserX,
  X,
} from "reicon-react";
import { downloadPhotos } from "@/lib/download";
import { deleteHidden, hidePhotos, unhidePhotos } from "@/lib/hidden";
import { changePhotos, deletePhotos, trashPhotos } from "@/lib/library-store";
import { showToast } from "@/lib/toasts";
import type { Photo } from "@/lib/types";
import { AlbumPicker } from "./album-picker";
import { FolderPicker } from "./folder-picker";
import type { GalleryMode } from "./gallery";
import { ConfirmModal } from "./modal";

function BarButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-tile hover:bg-background/15 active:scale-95"
    >
      {children}
    </button>
  );
}

const icon = { size: 22, weight: "Filled", "aria-hidden": true } as const;

/** Actions for the selected photos. Every action ends the selection. */
export function SelectionBar({
  selected,
  mode,
  albumId,
  folderId,
  onRemove,
  onClear,
}: {
  selected: Photo[];
  mode: GalleryMode;
  albumId?: string;
  folderId?: string;
  onRemove?: (ids: string[]) => void;
  onClear: () => void;
}) {
  const [dialog, setDialog] = useState<"album" | "folder" | "delete" | null>(null);
  const ids = selected.map((photo) => photo.id);
  const allFavorite = selected.every((photo) => photo.favorite);

  function run(action: () => void) {
    action();
    onClear();
  }

  return (
    <>
      <motion.div
        role="toolbar"
        aria-label="Selected items"
        initial={{ y: 140 }}
        animate={{ y: 0 }}
        exit={{ y: 140 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center rounded-panel bg-foreground p-1.5 text-background shadow-xl md:bottom-6 md:left-(--rail)"
      >
        <BarButton label="Clear selection" onClick={onClear}>
          <X {...icon} />
        </BarButton>
        <motion.span
          key={ids.length}
          initial={{ y: -8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="mr-auto px-1 text-lg font-semibold tabular-nums"
        >
          {ids.length}
        </motion.span>

        {mode === "hidden" ? (
          <>
            <BarButton
              label="Show in Photos again"
              onClick={() => run(() => void unhidePhotos(ids))}
            >
              <Eye {...icon} />
            </BarButton>
            <BarButton
              label="Download"
              onClick={() => run(() => void downloadPhotos(selected))}
            >
              <Download {...icon} />
            </BarButton>
            <BarButton
              label="Delete forever"
              onClick={() => setDialog("delete")}
            >
              <Trash {...icon} />
            </BarButton>
          </>
        ) : mode === "trash" ? (
          <>
            <BarButton
              label="Restore"
              onClick={() =>
                run(async () => {
                  if (await changePhotos(ids, { trashed: false })) {
                    showToast("Restored");
                  }
                })
              }
            >
              <Undo {...icon} />
            </BarButton>
            <BarButton
              label="Delete forever"
              onClick={() => setDialog("delete")}
            >
              <Trash {...icon} />
            </BarButton>
          </>
        ) : (
          <>
            <BarButton
              label={allFavorite ? "Remove from favorites" : "Add to favorites"}
              onClick={() =>
                run(() => void changePhotos(ids, { favorite: !allFavorite }))
              }
            >
              <Heart {...icon} />
            </BarButton>
            <BarButton label="Add to album" onClick={() => setDialog("album")}>
              <AlbumIcon {...icon} />
            </BarButton>
            {mode === "album" && (
              <BarButton
                label="Remove from this album"
                onClick={() =>
                  run(() => void changePhotos(ids, { removeAlbum: albumId }))
                }
              >
                <GalleryRemove {...icon} />
              </BarButton>
            )}
            {mode === "person" && (
              <BarButton
                label="Not this person"
                onClick={() => run(() => onRemove?.(ids))}
              >
                <UserX {...icon} />
              </BarButton>
            )}
            <BarButton
              label="Download"
              onClick={() => run(() => void downloadPhotos(selected))}
            >
              <Download {...icon} />
            </BarButton>
            <BarButton
              label="Move to folder"
              onClick={() => setDialog("folder")}
            >
              <FolderMove {...icon} />
            </BarButton>
            {mode === "folder" && (
              <BarButton
                label="Move back to Photos"
                onClick={() =>
                  run(async () => {
                    if (await changePhotos(ids, { folderId: null })) {
                      showToast("Moved back to Photos");
                    }
                  })
                }
              >
                <FolderRemove {...icon} />
              </BarButton>
            )}
            <BarButton
              label="Move to Hidden"
              onClick={() => run(() => void hidePhotos(ids))}
            >
              <EyeSlash {...icon} />
            </BarButton>
            <BarButton
              label="Move to trash"
              onClick={() => run(() => void trashPhotos(ids))}
            >
              <Trash {...icon} />
            </BarButton>
          </>
        )}
      </motion.div>

      {dialog === "album" && (
        <AlbumPicker
          photoIds={ids}
          onAdded={onClear}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "folder" && (
        <FolderPicker
          photoIds={ids}
          currentId={folderId}
          onMoved={onClear}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "delete" && (
        <ConfirmModal
          title="Delete forever?"
          text={`${ids.length === 1 ? "This item" : `These ${ids.length} items`} will be deleted from your server. This cannot be undone.`}
          confirmLabel="Delete forever"
          onConfirm={() =>
            run(
              () =>
                void (mode === "hidden"
                  ? deleteHidden(ids)
                  : deletePhotos(ids)),
            )
          }
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
