"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, Edit, Trash, Upload } from "reicon-react";
import { Gallery } from "@/components/gallery";
import { ConfirmModal, NameModal } from "@/components/modal";
import { EmptyState, PageHeader } from "@/components/page-parts";
import { deleteAlbum, library, renameAlbum } from "@/lib/library-store";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";

const iconButton =
  "grid size-11 place-items-center rounded-control transition-colors hover:bg-raised active:scale-95";

export default function AlbumPage() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const { photos, albums, status } = useStore(library);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);

  const album = albums.find((item) => item.id === id);
  const inAlbum = useMemo(
    () =>
      photos.filter((photo) => !photo.trashedAt && photo.albumIds.includes(id)),
    [photos, id],
  );

  if (status === "ready" && !album) {
    return (
      <EmptyState
        title="Album not found"
        text="It may have been deleted on another device."
      />
    );
  }

  async function remove() {
    try {
      await deleteAlbum(id);
      router.replace("/albums");
      showToast("Album deleted");
    } catch (error) {
      showToast((error as Error).message);
    }
  }

  return (
    <>
      <Link
        href="/albums"
        className="mb-1 -ml-2 inline-flex h-11 items-center gap-2 rounded-control px-2 text-muted hover:text-foreground"
      >
        <ArrowLeft size={20} weight="Filled" aria-hidden /> Albums
      </Link>
      {album && (
        <PageHeader title={album.name}>
          <div className="-mr-2 flex">
            <Link
              href={`/upload?album=${id}`}
              aria-label="Upload to this album"
              title="Upload to this album"
              className={iconButton}
            >
              <Upload size={22} weight="Filled" aria-hidden />
            </Link>
            <button
              type="button"
              aria-label="Rename album"
              title="Rename album"
              onClick={() => setDialog("rename")}
              className={iconButton}
            >
              <Edit size={22} weight="Filled" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Delete album"
              title="Delete album"
              onClick={() => setDialog("delete")}
              className={iconButton}
            >
              <Trash size={22} weight="Filled" aria-hidden />
            </button>
          </div>
        </PageHeader>
      )}
      <Gallery
        photos={inAlbum}
        mode="album"
        albumId={id}
        empty={
          <EmptyState
            title="This album is empty"
            text="Upload photos to it, or select photos in your library and add them."
            uploadHref={`/upload?album=${id}`}
          />
        }
      />
      {album && dialog === "rename" && (
        <NameModal
          title="Rename album"
          initialName={album.name}
          saveLabel="Save name"
          onSave={(name) => renameAlbum(id, name)}
          onClose={() => setDialog(null)}
        />
      )}
      {album && dialog === "delete" && (
        <ConfirmModal
          title={`Delete ${album.name}?`}
          text="Only the album is deleted. Its photos stay in your library."
          confirmLabel="Delete album"
          onConfirm={() => void remove()}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
