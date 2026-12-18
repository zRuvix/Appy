"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Settings2, SidebarLeft } from "reicon-react";
import { watchForFaces } from "@/lib/face-scanner";
import { countItems, formatBytes } from "@/lib/format";
import { watchForNudity } from "@/lib/nudity";
import { library, loadLibrary, refreshIfOld } from "@/lib/library-store";
import { watchForIdle } from "@/lib/lock";
import { calmMotion, sidebarCollapsed, toggleSidebar } from "@/lib/preferences";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";
import { watchForUpdates } from "@/lib/updates";
import { addUploads, totalProgress, uploads } from "@/lib/uploads";
import { isCurrent, usePages } from "./app-pages";
import { ApertureMark } from "./aperture";
import { LockButton } from "./lock-button";
import { MobileMenu } from "./mobile-menu";
import { ThemeToggle } from "./theme-toggle";
import { Toaster } from "./toaster";

/** A sidebar label, and the hint that replaces it when the sidebar is narrow. */
function RailLabel({ text, order }: { text: string; order: number }) {
  return (
    <>
      <span
        className="rail-label relative"
        style={{ "--order": order } as React.CSSProperties}
      >
        {text}
      </span>
      <span
        aria-hidden
        className="rail-tip pointer-events-none absolute left-full z-10 ml-3 origin-left rounded-tile bg-foreground px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-background"
      >
        {text}
      </span>
    </>
  );
}

const railRow =
  "rail-row relative flex h-11 w-full min-w-0 items-center gap-3 px-3 font-semibold";

function Navigation() {
  const pathname = usePathname();
  const pages = usePages();
  const progress = totalProgress(useStore(uploads));

  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {pages.map(({ href, label, Icon }, order) => {
        const active = isCurrent(href, pathname);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`${railRow} rounded-control transition-colors ${active ? "text-ink" : "text-muted hover:text-foreground"}`}
          >
            {active && (
              <motion.span
                layoutId="active-side"
                transition={{ type: "spring", stiffness: 480, damping: 36 }}
                className="absolute inset-0 rounded-control bg-film"
              />
            )}
            <Icon
              size={22}
              weight="Filled"
              aria-hidden
              className="relative shrink-0"
            />
            <RailLabel text={label} order={order} />
            {href === "/upload" && progress !== null && (
              <span className="absolute right-1.5 text-xs font-bold tabular-nums in-data-[sidebar=collapsed]:top-0 in-data-[sidebar=collapsed]:right-1 in-data-[sidebar=collapsed]:text-[0.6rem]">
                {Math.round(progress * 100)}%
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function SettingsLink() {
  const active = usePathname() === "/settings";
  return (
    <Link
      href="/settings"
      aria-current={active ? "page" : undefined}
      className={`${railRow} rounded-control transition-colors active:scale-95 ${active ? "bg-film text-ink" : "hover:bg-raised"}`}
    >
      <Settings2 size={22} weight="Filled" aria-hidden className="shrink-0" />
      <RailLabel text="Settings" order={6} />
    </Link>
  );
}

function Storage() {
  const { photos, status } = useStore(library);
  if (status !== "ready") return null;
  const bytes = photos.reduce((sum, photo) => sum + photo.size, 0);
  return (
    <p className="rail-label mb-1 px-3 text-sm text-muted">
      {countItems(photos.length)}, {formatBytes(bytes)}
    </p>
  );
}

function Sidebar() {
  const collapsed = useStore(sidebarCollapsed);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "b" || event.altKey || event.shiftKey) {
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <aside className="sidebar fixed inset-y-0 left-0 z-20 hidden flex-col p-4 md:flex">
      <Link
        href="/"
        aria-label="Appy, all photos"
        className="mb-6 flex h-11 items-center gap-3 rounded-control px-[7px] text-xl font-extrabold"
      >
        <motion.span
          initial={false}
          animate={{ rotate: collapsed ? -90 : 0 }}
          transition={{ type: "spring", stiffness: 170, damping: 17 }}
          className="size-8 shrink-0 overflow-hidden rounded-tile"
        >
          <ApertureMark open={collapsed ? 0.28 : 0.5} className="size-full" />
        </motion.span>
        <span className="rail-label">Appy</span>
      </Link>
      <Navigation />
      <div className="mt-auto flex flex-col gap-1">
        <Storage />
        <SettingsLink />
        <ThemeToggle className={railRow}>
          {(next) => (
            <RailLabel
              text={next === "dark" ? "Black theme" : "Cream theme"}
              order={6}
            />
          )}
        </ThemeToggle>
        <LockButton className={railRow}>
          <RailLabel text="Lock" order={7} />
        </LockButton>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-expanded={!collapsed}
          aria-keyshortcuts="Control+B Meta+B"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={`${railRow} rounded-control transition-colors hover:bg-raised active:scale-95`}
        >
          <motion.span
            initial={false}
            animate={{ rotateY: collapsed ? 180 : 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 20 }}
            className="size-5.5 shrink-0"
          >
            <SidebarLeft size={22} weight="Filled" aria-hidden />
          </motion.span>
          <RailLabel text={collapsed ? "Expand" : "Collapse"} order={8} />
        </button>
      </div>
    </aside>
  );
}

/** Lets files be dropped on any page. */
function DropTarget() {
  const router = useRouter();
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) =>
      event.dataTransfer?.types.includes("Files") ?? false;
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth += 1;
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth -= 1;
      if (depth <= 0) setDragging(false);
    };
    const over = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      // The upload page keeps its chosen album or folder in the address.
      // Photos dropped on an open folder go straight into it.
      const { pathname, search } = window.location;
      const query = new URLSearchParams(search);
      const onUploadPage = pathname === "/upload";
      const inFolder = pathname.startsWith("/folders/view");
      addUploads(event.dataTransfer!.files, {
        albumId: onUploadPage ? query.get("album") : null,
        folderId: onUploadPage
          ? query.get("folder")
          : inFolder
            ? query.get("id")
            : null,
      });
      if (!onUploadPage && !inFolder) router.push("/upload");
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [router]);

  return (
    <AnimatePresence>
      {dragging && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="pointer-events-none fixed inset-0 z-60 grid place-items-center bg-film text-ink"
        >
          <motion.p
            initial={{ scale: 0.85 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 18 }}
            className="text-4xl font-extrabold md:text-6xl"
          >
            Drop to upload
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const calm = useStore(calmMotion);
  const router = useRouter();
  useEffect(() => {
    void watchForUpdates((release) =>
      showToast(`Appy ${release.version} is ready`, {
        label: "See",
        run: () => router.push("/settings#about"),
      }),
    );
  }, [router]);
  useEffect(() => {
    void loadLibrary();
    const stopFaces = watchForFaces();
    const stopNudity = watchForNudity();
    const stopIdle = watchForIdle();
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshIfOld();
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (totalProgress(uploads.get()) !== null) event.preventDefault();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      stopFaces();
      stopNudity();
      stopIdle();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, []);

  return (
    <MotionConfig reducedMotion={calm ? "always" : "user"}>
      <Sidebar />

      <MobileMenu>
        <main className="beside-sidebar min-w-0 flex-1 overflow-x-clip px-4 pt-1 pb-[calc(2rem+env(safe-area-inset-bottom))] md:px-6 md:pt-6 md:pb-10">
          {children}
        </main>
      </MobileMenu>

      <DropTarget />
      <Toaster />
    </MotionConfig>
  );
}
