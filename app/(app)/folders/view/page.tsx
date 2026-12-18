"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Edit, Trash, Upload } from "reicon-react";
import { Gallery } from "@/components/gallery";
import {
  ConfirmModal,
  NameModal,
  primaryButton,
  quietButton,
} from "@/components/modal";
import { centered, PageHeader } from "@/components/page-parts";
import { deleteFolder, library, renameFolder } from "@/lib/library-store";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";
import { addUploads, totalProgress, uploads } from "@/lib/uploads";

const iconButton =
  "grid size-11 place-items-center rounded-control transition-colors hover:bg-raised active:scale-95";

export default function FolderPage() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const { photos, folders, status } = useStore(library);
  const list = useStore(uploads);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const folder = folders.find((item) => item.id === id);
  const inFolder = useMemo(
    () => photos.filter((photo) => !photo.trashedAt && photo.folderId === id),
    [photos, id],
  );
  const progress = totalProgress(list.filter((item) => item.folderId === id));
  const choose = () => input.current?.click();

  if (status === "ready" && !folder) {
    return (
      <div className={centered}>
        <h2 className="text-2xl font-bold">Folder not found</h2>
        <p className="mt-2 max-w-md text-lg text-balance text-muted">
          It may have been deleted on another device.
        </p>
      </div>
    );
  }

  async function remove() {
    try {
      await deleteFolder(id);
      router.replace("/folders");
      showToast("Folder deleted. Its photos are back in Photos.");
    } catch (error) {
      showToast((error as Error).message);
    }
  }

  return (
    <>
      <Link
        href="/folders"
        className="mb-1 -ml-2 inline-flex h-11 items-center gap-2 rounded-control px-2 text-muted hover:text-foreground"
      >
        <ArrowLeft size={20} weight="Filled" aria-hidden /> Folders
      </Link>
      {folder && (
        <PageHeader title={folder.name}>
          <div className="-mr-2 flex items-center gap-1">
            <button type="button" onClick={choose} className={primaryButton}>
              <Upload size={20} weight="Filled" aria-hidden />
              {progress === null
                ? "Upload here"
                : `${Math.round(progress * 100)}% uploaded`}
            </button>
            <button
              type="button"
              aria-label="Rename folder"
              title="Rename folder"
              onClick={() => setDialog("rename")}
              className={iconButton}
            >
              <Edit size={22} weight="Filled" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Delete folder"
              title="Delete folder"
              onClick={() => setDialog("delete")}
              className={iconButton}
            >
              <Trash size={22} weight="Filled" aria-hidden />
            </button>
          </div>
        </PageHeader>
      )}
      <input
        ref={input}
        type="file"
        multiple
        accept="image/*,video/*"
        aria-label="Photos and videos"
        className="hidden"
        onChange={(event) => {
          addUploads(event.target.files ?? [], { folderId: id });
          // Lets the same file be chosen again.
          event.target.value = "";
        }}
      />
      <Gallery
        photos={inFolder}
        mode="folder"
        folderId={id}
        empty={
          progress === null && (
            <div className={centered}>
              <h2 className="text-2xl font-bold">This folder is empty</h2>
              <p className="mt-2 max-w-md text-lg text-balance text-muted">
                Upload photos here, or drop them on this page. They stay out
                of Photos.
              </p>
              <button
                type="button"
                onClick={choose}
                className={`${quietButton} mt-6`}
              >
                Upload photos
              </button>
            </div>
          )
        }
      />
      {folder && dialog === "rename" && (
        <NameModal
          title="Rename folder"
          label="Folder name"
          initialName={folder.name}
          saveLabel="Save name"
          onSave={(name) => renameFolder(id, name)}
          onClose={() => setDialog(null)}
        />
      )}
      {folder && dialog === "delete" && (
        <ConfirmModal
          title={`Delete ${folder.name}?`}
          text="Only the folder is deleted. Its photos go back to Photos."
          confirmLabel="Delete folder"
          onConfirm={() => void remove()}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
