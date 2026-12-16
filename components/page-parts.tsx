import Link from "next/link";
import { primaryButton } from "./modal";

export function PageHeader({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <title>{`${title} - Appy`}</title>
      <h1 className="min-w-0 text-3xl font-extrabold break-words">{title}</h1>
      {children}
    </div>
  );
}

/** Fills what is left of the screen, with its content in the middle. */
export const centered =
  "flex min-h-[calc(100svh-17rem)] flex-col items-center justify-center py-8 text-center";

export function EmptyState({
  title,
  text,
  uploadHref,
}: {
  title: string;
  text: string;
  uploadHref?: string;
}) {
  return (
    <div className={centered}>
      <h2 className="text-2xl font-bold">{title}</h2>
      <p className="mt-2 max-w-md text-lg text-balance text-muted">{text}</p>
      {uploadHref && (
        <Link href={uploadHref} className={`${primaryButton} mt-6`}>
          Upload photos
        </Link>
      )}
    </div>
  );
}
