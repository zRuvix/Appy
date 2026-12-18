"use client";

import { useState } from "react";
import { Folder as FolderIcon, FolderPlus } from "reicon-react";
import { changePhotos, createFolder, library } from "@/lib/library-store";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";
import type { Folder } from "@/lib/types";
import { Modal, NameModal } from "./modal";

const row =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-3 text-left hover:bg-raised disabled:opacity-50 disabled:hover:bg-transparent";

/** Moves photos into a folder, which takes them out of Photos. */
export function FolderPicker({
  photoIds,
  currentId,
  onClose,
  onMoved,
}: {
  photoIds: string[];
  /** The folder they are in now. */
  currentId?: string;
  onClose: () => void;
  onMoved?: () => void;
}) {
  const { folders } = useStore(library);
  const [naming, setNaming] = useState(folders.length === 0);

  async function move(folder: Folder) {
    onClose();
    onMoved?.();
    if (await changePhotos(photoIds, { folderId: folder.id })) {
      showToast(`Moved to ${folder.name}`);
    }
  }

  if (naming) {
    return (
      <NameModal
        title="New folder"
        label="Folder name"
        saveLabel="Create and move"
        onSave={async (name) => move(await createFolder(name))}
        onClose={onClose}
      />
    );
  }

  return (
    <Modal title="Move to folder" onClose={onClose}>
      <p className="-mt-1 mb-3 text-muted">
        Photos in a folder stay out of Photos, unless its settings show them.
      </p>
      <div className="-mx-3 max-h-80 overflow-y-auto">
        <button type="button" onClick={() => setNaming(true)} className={row}>
          <FolderPlus size={20} weight="Filled" aria-hidden /> New folder
        </button>
        {folders.map((folder) => (
          <button
            key={folder.id}
            type="button"
            disabled={folder.id === currentId}
            onClick={() => move(folder)}
            className={row}
          >
            <FolderIcon size={20} weight="Filled" aria-hidden />
            <span className="truncate">{folder.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
