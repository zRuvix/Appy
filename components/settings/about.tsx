"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Refresh } from "reicon-react";
import { countItems, formatBytes, formatUptime } from "@/lib/format";
import { library } from "@/lib/library-store";
import { request } from "@/lib/request";
import { useStore } from "@/lib/store";
import { showToast } from "@/lib/toasts";
import type { ServerInfo } from "@/lib/types";
import { ApertureMark } from "../aperture";
import { Row, rowButton, Section } from "./parts";

const APP_VERSION = process.env.APP_VERSION!;
const built = new Date(process.env.APP_BUILT!);

type Answer = { info: ServerInfo; milliseconds: number };

async function ask(): Promise<Answer> {
  const info = await request<ServerInfo>("/api/info");
  // A second, empty question shows how fast the connection is.
  const start = performance.now();
  await fetch("/api/health", { cache: "no-store" });
  return { info, milliseconds: Math.round(performance.now() - start) };
}

export function AboutSection() {
  const { photos, albums, space } = useStore(library);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    ask().then(
      (next) => {
        setAnswer(next);
        setError("");
      },
      (problem: Error) => setError(problem.message),
    );
  }, []);
  useEffect(load, [load]);

  const info = answer?.info;
  const facts: [string, string][] = info
    ? [
        ["Server version", info.version],
        ["Running for", formatUptime(info.uptimeSeconds)],
        ["System", info.system],
        ["Processor cores", String(info.processors)],
        ...(info.memory
          ? [["Memory used", formatBytes(info.memory)] as [string, string]]
          : []),
        ["Response time", `${answer.milliseconds} ms`],
        [
          "Connection",
          window.location.protocol === "https:"
            ? "Encrypted (HTTPS)"
            : "Not encrypted (HTTP)",
        ],
        ["Data folder", info.dataFolder],
        ["Data on disk", formatBytes(info.dataSize)],
        ...(space
          ? [["Free on disk", formatBytes(space.free)] as [string, string]]
          : []),
        ["Library", `${countItems(photos.length)}, ${albums.length} albums`],
        ["Unfinished uploads", String(info.unfinishedUploads)],
      ]
    : [];

  async function copy() {
    const lines = [["App version", APP_VERSION], ...facts];
    try {
      await navigator.clipboard.writeText(
        lines.map((line) => line.join(": ")).join("\n"),
      );
      showToast("Copied");
    } catch {
      showToast("This browser does not allow copying here.");
    }
  }

  return (
    <Section title="About">
      <div className="flex items-center gap-4 py-4">
        <ApertureMark open={0.5} className="size-14 shrink-0 rounded-control" />
        <div className="min-w-0">
          <p className="text-lg font-extrabold">Appy {APP_VERSION}</p>
          <p className="text-sm text-muted">
            Built{" "}
            {built.toLocaleDateString("en", {
              day: "numeric",
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            })}
          </p>
        </div>
      </div>
      {info && info.version !== APP_VERSION && (
        <Row
          title="This page is from another version"
          text={`The server runs ${info.version}. Reload to match it.`}
        >
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={rowButton}
          >
            Reload
          </button>
        </Row>
      )}
      {error && <Row title="The server did not answer" text={error} />}
      {info && (
        <dl className="grid gap-x-6 gap-y-3 py-4 sm:grid-cols-2">
          {facts.map(([name, value]) => (
            <div key={name} className="min-w-0">
              <dt className="text-sm text-muted">{name}</dt>
              <dd className="font-semibold break-words tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-wrap gap-2 py-4">
        <button type="button" onClick={load} className={rowButton}>
          <Refresh size={18} weight="Filled" aria-hidden /> Check again
        </button>
        {info && (
          <button type="button" onClick={copy} className={rowButton}>
            <Copy size={18} weight="Filled" aria-hidden /> Copy details
          </button>
        )}
      </div>
    </Section>
  );
}
