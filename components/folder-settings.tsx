"use client";

import { useState } from "react";
import { Edit, Trash } from "reicon-react";
import { changeFolder, renameFolder } from "@/lib/library-store";
import type { Folder } from "@/lib/types";
import { ConfirmModal, Modal, NameModal } from "./modal";
import { Switch } from "./switch";

const row =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-3 text-left font-semibold hover:bg-raised";

/** What a folder does: whether Photos shows it, its name, and deleting it. */
export function FolderSettings({
  folder,
  onDelete,
  onClose,
}: {
  folder: Folder;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<"main" | "rename" | "delete">("main");

  if (step === "rename") {
    return (
      <NameModal
        title="Rename folder"
        label="Folder name"
        initialName={folder.name}
        saveLabel="Save name"
        onSave={(name) => renameFolder(folder.id, name)}
        onClose={onClose}
      />
    );
  }
  if (step === "delete") {
    return (
      <ConfirmModal
        title={`Delete ${folder.name}?`}
        text="Only the folder is deleted. Its photos go back to Photos."
        confirmLabel="Delete folder"
        onConfirm={onDelete}
        onClose={onClose}
      />
    );
  }

  return (
    <Modal title="Folder settings" onClose={onClose}>
      <div className="flex items-center gap-4 rounded-control bg-raised py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Show in Photos</p>
          <p className="text-sm text-muted">
            {folder.showInPhotos
              ? "Its photos also show in Photos and Memories."
              : "Its photos stay only in this folder."}
          </p>
        </div>
        <Switch
          label="Show in Photos"
          on={folder.showInPhotos}
          onChange={(on) => void changeFolder(folder.id, { showInPhotos: on })}
        />
      </div>
      <div className="-mx-3 mt-3">
        <button type="button" onClick={() => setStep("rename")} className={row}>
          <Edit size={20} weight="Filled" aria-hidden /> Rename folder
        </button>
        <button
          type="button"
          onClick={() => setStep("delete")}
          className={`${row} text-danger`}
        >
          <Trash size={20} weight="Filled" aria-hidden /> Delete folder
        </button>
      </div>
    </Modal>
  );
}
