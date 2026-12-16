import { Album, Gallery, Heart, Trash, Upload, Users } from "reicon-react";

export const PAGES = [
  { href: "/", label: "Photos", Icon: Gallery },
  { href: "/albums", label: "Albums", Icon: Album },
  { href: "/people", label: "People", Icon: Users },
  { href: "/upload", label: "Upload", Icon: Upload },
  { href: "/favorites", label: "Favorites", Icon: Heart },
  { href: "/trash", label: "Trash", Icon: Trash },
];

export const isCurrent = (href: string, pathname: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);
