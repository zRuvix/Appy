import { useCallback } from "react";
import { library } from "./library-store";
import { useStore } from "./store";
import type { Photo, Sensitivity, Settings } from "./types";

/*
 * Scores from here up are blurred. A score of 0.5 means revealing clothes or
 * underwear, and 1 means nudity, so only "high" also blurs what is revealing.
 */
const LIMITS: Record<Sensitivity, number> = {
  low: 0.85,
  medium: 0.65,
  high: 0.3,
};

type Scored = Pick<Photo, "nudity" | "nudityDoubt" | "blur">;

/** The owner's own choice for a photo wins over the detector. */
export const isSensitive = (photo: Scored, settings: Settings) =>
  photo.blur ??
  (settings.blurNudity &&
    (photo.nudityDoubt || (photo.nudity ?? 0) >= LIMITS[settings.sensitivity]));

export function useIsSensitive() {
  const { settings } = useStore(library);
  return useCallback(
    (photo: Scored) => isSensitive(photo, settings),
    [settings],
  );
}
