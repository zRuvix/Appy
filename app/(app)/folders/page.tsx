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

// The newest photos sit tucked inside, peeking over the front. Under the
// pointer the front tips open toward you and the photos rise out and fan.
const PAPERS = [
  {
    rest: { x: "0%", y: "6%", rotate: 0 },
    open: { x: "0%", y: "-30%", rotate: -3 },
  },
  {
    rest: { x: "4%", y: "3%", rotate: 4 },
    open: { x: "24%", y: "-16%", rotate: 13 },
  },
  {
    rest: { x: "-4%", y: "1%", rotate: -5 },
    open: { x: "-24%", y: "-14%", rotate: -15 },
  },
];

const FLAP = {
  rest: { rotateX: 0 },
  open: { rotateX: -38 },
};

const spring = { type: "spring", stiffness: 260, damping: 18 } as const;

function FolderCard({ folder, photos }: { folder: Folder; photos: Photo[] }) {
  const isSensitive = useIsSensitive();
  const papers = photos
    .filter((photo) => photo.hasThumb)
    .slice(0, PAPERS.length);
  return (
    <motion.div
      initial="rest"
      animate="rest"
      whileHover="open"
      whileFocus="open"
    >
      <Link
        href={`/folders/view?id=${folder.id}`}
        className="block rounded-panel"
      >
        <div className="relative mb-3 aspect-square perspective-[700px]">
          {/* The back, with its tab. */}
          <span className="absolute top-[6%] left-0 h-[12%] w-2/5 rounded-t-control bg-foreground/12" />
          <span className="absolute inset-x-0 top-[14%] bottom-0 rounded-panel rounded-tl-none bg-foreground/12" />

          {papers.map((photo, index) => (
            <motion.div
              key={photo.id}
              variants={PAPERS[index]}
              transition={{ ...spring, delay: index * 0.04 }}
              style={{
                zIndex: PAPERS.length - index,
                backgroundColor: photo.color,
              }}
              className="absolute inset-x-[14%] top-[22%] bottom-[16%] origin-bottom overflow-hidden rounded-tile shadow-md"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- private file */}
              <img
                src={fileUrl(photo.id, "thumb")}
                alt=""
                draggable={false}
                className={`size-full object-cover ${isSensitive(photo) ? blurredImage : ""}`}
              />
              {isSensitive(photo) && <BlurMark />}
            </motion.div>
          ))}

          {/* The front, hinged at the bottom. */}
          <motion.div
            variants={FLAP}
            transition={spring}
            className="absolute inset-x-0 bottom-0 z-10 grid h-[60%] origin-bottom place-items-end justify-start rounded-panel bg-[color-mix(in_oklab,var(--raised),var(--foreground)_9%)] p-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_-6px_16px_-8px_rgb(0_0_0/0.35)] transform-3d"
          >
            {papers.length === 0 && (
              <FolderIcon
                size={28}
                weight="Filled"
                aria-hidden
                className="text-muted"
              />
            )}
          </motion.div>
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
      <div className="isolate mt-4 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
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
