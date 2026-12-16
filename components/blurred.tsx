import { EyeSlash } from "reicon-react";

/** Classes for an image that must not be recognisable. */
export const blurredImage = "scale-125 blur-2xl saturate-75";

/** Marks a blurred picture. Fills its parent. */
export function BlurMark({ size = 24 }: { size?: number }) {
  return (
    <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/25 text-white">
      <EyeSlash size={size} weight="Filled" aria-hidden />
    </span>
  );
}
