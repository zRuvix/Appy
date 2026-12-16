"use client";

import { useMemo } from "react";
import { Gallery } from "@/components/gallery";
import { EmptyState, PageHeader } from "@/components/page-parts";
import { TileSizeControl } from "@/components/tile-size-control";
import { library } from "@/lib/library-store";
import { useStore } from "@/lib/store";

export default function FavoritesPage() {
  const { photos } = useStore(library);
  const favorites = useMemo(
    () => photos.filter((photo) => photo.favorite && !photo.trashedAt),
    [photos],
  );
  return (
    <>
      <PageHeader title="Favorites">
        {favorites.length > 0 && <TileSizeControl />}
      </PageHeader>
      <Gallery
        photos={favorites}
        empty={
          <EmptyState
            title="No favorites yet"
            text="Open a photo and tap the heart to keep it here."
          />
        }
      />
    </>
  );
}
