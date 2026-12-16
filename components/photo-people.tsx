"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { personResolver } from "@/lib/face-groups";
import { faces } from "@/lib/faces-store";
import { useStore } from "@/lib/store";
import type { Photo } from "@/lib/types";
import { FaceCrop } from "./face-crop";
import { FaceEditor } from "./person-picker";

/** The faces in one photo. Choosing one names or corrects it. */
export function PhotoPeople({ photo }: { photo: Photo }) {
  const state = useStore(faces);
  const [editing, setEditing] = useState<string | null>(null);
  const found = useMemo(() => {
    const resolve = personResolver(state.people);
    return (state.photos[photo.id] ?? [])
      .map((face) => ({ face, person: resolve(face.personId) }))
      .filter(({ person }) => !person?.hidden)
      .sort((a, b) => a.face.box[0] - b.face.box[0]);
  }, [state, photo.id]);
  const edited = found.find(({ face }) => face.id === editing);

  if (found.length === 0) return null;
  return (
    <section aria-label="People in this photo" className="mb-6">
      <ul className="flex flex-wrap gap-2">
        {found.map(({ face, person }, index) => (
          <motion.li
            key={face.id}
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{
              type: "spring",
              stiffness: 420,
              damping: 24,
              delay: index * 0.04,
            }}
          >
            <button
              type="button"
              aria-label={`${person?.name || "Person without a name"}, change`}
              onClick={() => setEditing(face.id)}
              className="group block w-16 text-center text-sm"
            >
              <span className="block size-16 transition-transform group-hover:scale-105 group-active:scale-95">
                <FaceCrop photo={photo} face={face} pixels={128} />
              </span>
              <span
                className={`mt-1 block truncate ${person?.name ? "font-semibold" : "text-muted"}`}
              >
                {person?.name || "Name?"}
              </span>
            </button>
          </motion.li>
        ))}
      </ul>
      {edited && (
        <FaceEditor
          face={{ photoId: photo.id, faceId: edited.face.id }}
          person={edited.person}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
