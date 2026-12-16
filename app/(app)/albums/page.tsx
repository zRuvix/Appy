"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Plus } from "reicon-react";
import { NameModal, primaryButton } from "@/components/modal";
import { BlurMark, blurredImage } from "@/components/blurred";
import { EmptyState, PageHeader } from "@/components/page-parts";
import { countItems } from "@/lib/format";
import { createAlbum, library } from "@/lib/library-store";
import { fileUrl } from "@/lib/request";
import { useIsSensitive } from "@/lib/sensitive";
import { useStore } from "@/lib/store";
import type { Album, Photo } from "@/lib/types";

// The three newest photos lie in a stack, and fan out under the pointer.
const FAN = [
  { rest: { rotate: 0, x: 0, y: 0 }, spread: { rotate: -7, x: "-9%", y: 0 } },
  { rest: { rotate: 4, x: 3, y: -3 }, spread: { rotate: 1, x: "1%", y: "-6%" } },
  { rest: { rotate: -4, x: -3, y: -5 }, spread: { rotate: 9, x: "11%", y: "-3%" } },
];

function AlbumCard({ album, photos }: { album: Album; photos: Photo[] }) {
  const isSensitive = useIsSensitive();
  const covers = photos.filter((photo) => photo.hasThumb).slice(0, FAN.length);
  return (
    <motion.div initial="rest" animate="rest" whileHover="spread" whileFocus="spread">
      <Link href={`/albums/view?id=${album.id}`} className="block rounded-panel">
        <div className="relative mx-[8%] mt-[8%] mb-4 aspect-square">
          {covers.length === 0 && (
            <div className="absolute inset-0 rounded-panel bg-raised" />
          )}
          {covers.map((photo, index) => (
            <motion.div
              key={photo.id}
              variants={FAN[index]}
              transition={{ type: "spring", stiffness: 320, damping: 20 }}
              style={{ zIndex: -index, backgroundColor: photo.color }}
              className="absolute inset-0 origin-bottom overflow-hidden rounded-panel shadow-md"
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
        </div>
        <p className="truncate text-lg font-semibold">{album.name}</p>
        <p className="text-muted">{countItems(photos.length)}</p>
      </Link>
    </motion.div>
  );
}

export default function AlbumsPage() {
  const router = useRouter();
  const { photos, albums, status } = useStore(library);
  const [naming, setNaming] = useState(false);

  const byAlbum = useMemo(() => {
    const map = new Map<string, Photo[]>();
    for (const photo of photos) {
      if (photo.trashedAt) continue;
      for (const id of photo.albumIds) {
        const list = map.get(id);
        if (list) list.push(photo);
        else map.set(id, [photo]);
      }
    }
    return map;
  }, [photos]);

  return (
    <>
      <PageHeader title="Albums">
        <button
          type="button"
          onClick={() => setNaming(true)}
          className={primaryButton}
        >
          <Plus size={20} weight="Filled" aria-hidden /> New album
        </button>
      </PageHeader>

      {status === "ready" && albums.length === 0 && (
        <EmptyState
          title="No albums yet"
          text="Create an album, then select photos and add them to it."
        />
      )}
      <div className="isolate mt-4 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {albums.map((album) => (
          <AlbumCard
            key={album.id}
            album={album}
            photos={byAlbum.get(album.id) ?? []}
          />
        ))}
      </div>

      {naming && (
        <NameModal
          title="New album"
          saveLabel="Create album"
          onSave={async (name) => {
            const album = await createAlbum(name);
            router.push(`/albums/view?id=${album.id}`);
          }}
          onClose={() => setNaming(false)}
        />
      )}
    </>
  );
}
