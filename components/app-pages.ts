import {
  Album,
  EyeSlash,
  Folder,
  Gallery,
  Heart,
  Palette,
  Trash,
  Upload,
  Users,
} from "reicon-react";
import { hiddenInMenu } from "@/lib/preferences";
import { useStore } from "@/lib/store";

export const PAGES = [
  { href: "/", label: "Photos", Icon: Gallery },
  { href: "/albums", label: "Albums", Icon: Album },
  { href: "/folders", label: "Folders", Icon: Folder },
  { href: "/people", label: "People", Icon: Users },
  { href: "/year", label: "Year", Icon: Palette },
  { href: "/upload", label: "Upload", Icon: Upload },
  { href: "/favorites", label: "Favorites", Icon: Heart },
  { href: "/hidden", label: "Hidden", Icon: EyeSlash },
  { href: "/trash", label: "Trash", Icon: Trash },
];

/** The pages in the menu. Hidden can be left out on this device. */
export function usePages() {
  const showHidden = useStore(hiddenInMenu);
  return showHidden ? PAGES : PAGES.filter(({ href }) => href !== "/hidden");
}

export const isCurrent = (href: string, pathname: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);
