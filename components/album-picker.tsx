"use client";

import { useState } from "react";
import { Album as AlbumIcon, Plus } from "reicon-react";
import { changePhotos, createAlbum, library } from "@/lib/library-store";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";
import type { Album } from "@/lib/types";
import { Modal, NameModal } from "./modal";

const row =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-3 text-left hover:bg-raised";

export function AlbumPicker({
  photoIds,
  onClose,
  onAdded,
}: {
  photoIds: string[];
  onClose: () => void;
  onAdded?: () => void;
}) {
  const { albums } = useStore(library);
  const [naming, setNaming] = useState(albums.length === 0);

  async function add(album: Album) {
    onClose();
    onAdded?.();
    if (await changePhotos(photoIds, { addAlbum: album.id })) {
      showToast(`Added to ${album.name}`);
    }
  }

  if (naming) {
    return (
      <NameModal
        title="New album"
        saveLabel="Create album"
        onSave={async (name) => add(await createAlbum(name))}
        onClose={onClose}
      />
    );
  }

  return (
    <Modal title="Add to album" onClose={onClose}>
      <div className="-mx-3 max-h-80 overflow-y-auto">
        <button type="button" onClick={() => setNaming(true)} className={row}>
          <Plus size={20} weight="Filled" aria-hidden /> New album
        </button>
        {albums.map((album) => (
          <button
            key={album.id}
            type="button"
            onClick={() => add(album)}
            className={row}
          >
            <AlbumIcon size={20} weight="Filled" aria-hidden />
            <span className="truncate">{album.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
