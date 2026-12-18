"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Folder as FolderIcon, FolderPlus } from "reicon-react";
import { BlurMark, blurredImage } from "@/components/blurred";
import { NameModal, primaryButton } from "@/components/modal";
import { EmptyState, PageHeader } from "@/components/page-parts";
import { countItems } from "@/lib/format";
import { createFolder, library } from "@/lib/library-store";
import { fileUrl } from "@/lib/request";
import { useIsSensitive } from "@/lib/sensitive";
import { useStore } from "@/lib/store";
import type { Folder, Photo } from "@/lib/types";

/** A folder with its four newest photos showing through. */
function FolderCard({ folder, photos }: { folder: Folder; photos: Photo[] }) {
  const isSensitive = useIsSensitive();
  const covers = photos.filter((photo) => photo.hasThumb).slice(0, 4);
  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 420, damping: 24 }}
    >
      <Link
        href={`/folders/view?id=${folder.id}`}
        className="block rounded-panel"
      >
        <div className="relative mb-3 aspect-square">
          {/* The tab on top makes it read as a folder. */}
          <span className="absolute top-0 left-0 h-6 w-2/5 rounded-t-control bg-raised" />
          <div className="absolute inset-x-0 top-4 bottom-0 grid grid-cols-2 grid-rows-2 gap-1 overflow-hidden rounded-panel rounded-tl-none bg-raised p-2">
            {covers.length === 0 && (
              <span className="col-span-2 row-span-2 grid place-items-center text-muted">
                <FolderIcon size={40} weight="Filled" aria-hidden />
              </span>
            )}
            {covers.map((photo) => (
              <div
                key={photo.id}
                style={{ backgroundColor: photo.color }}
                className={`relative overflow-hidden rounded-tile ${covers.length === 1 ? "col-span-2 row-span-2" : covers.length === 2 ? "row-span-2" : ""}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- private file */}
                <img
                  src={fileUrl(photo.id, "thumb")}
                  alt=""
                  draggable={false}
                  className={`size-full object-cover ${isSensitive(photo) ? blurredImage : ""}`}
                />
                {isSensitive(photo) && <BlurMark />}
              </div>
            ))}
          </div>
        </div>
        <p className="truncate text-lg font-semibold">{folder.name}</p>
        <p className="text-muted">
          {countItems(photos.length)}
          {folder.showInPhotos && " · In Photos"}
        </p>
      </Link>
    </motion.div>
  );
}

export default function FoldersPage() {
  const router = useRouter();
  const { photos, folders, status } = useStore(library);
  const [naming, setNaming] = useState(false);

  const byFolder = useMemo(() => {
    const map = new Map<string, Photo[]>();
    for (const photo of photos) {
      if (photo.trashedAt || !photo.folderId) continue;
      const list = map.get(photo.folderId);
      if (list) list.push(photo);
      else map.set(photo.folderId, [photo]);
    }
    return map;
  }, [photos]);

  return (
    <>
      <PageHeader title="Folders">
        <button
          type="button"
          onClick={() => setNaming(true)}
          className={primaryButton}
        >
          <FolderPlus size={20} weight="Filled" aria-hidden /> New folder
        </button>
      </PageHeader>

      {status === "ready" && folders.length === 0 && (
        <EmptyState
          title="No folders yet"
          text="Photos you upload into a folder live there, and stay out of Photos unless you choose to show them."
        />
      )}
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {folders.map((folder) => (
          <FolderCard
            key={folder.id}
            folder={folder}
            photos={byFolder.get(folder.id) ?? []}
          />
        ))}
      </div>

      {naming && (
        <NameModal
          title="New folder"
          label="Folder name"
          saveLabel="Create folder"
          onSave={async (name) => {
            const folder = await createFolder(name);
            router.push(`/folders/view?id=${folder.id}`);
          }}
          onClose={() => setNaming(false)}
        />
      )}
    </>
  );
}
