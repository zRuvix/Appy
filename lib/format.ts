export function formatBytes(bytes: number) {
  if (bytes < 1000) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1000;
    unit += 1;
  } while (value >= 1000 && unit < units.length - 1);
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

export function formatDuration(seconds: number) {
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, "0")}`;
}

export function countItems(count: number) {
  return `${count.toLocaleString()} ${count === 1 ? "item" : "items"}`;
}

// Photo times have no time zone, so they parse as local and show as taken.
export const formatMonth = (takenAt: string) =>
  new Date(takenAt).toLocaleDateString("en", {
    month: "long",
    year: "numeric",
  });

export const formatDay = (takenAt: string) =>
  new Date(takenAt).toLocaleDateString("en", {
    weekday: "short",
    day: "numeric",
  });

export const formatDateTime = (takenAt: string, clock24 = false) =>
  new Date(takenAt).toLocaleString("en", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: clock24 ? "h23" : "h12",
  });

/** "3 days, 4 hours", with the two largest units. */
export function formatUptime(seconds: number) {
  const units = [
    ["day", 86_400],
    ["hour", 3600],
    ["minute", 60],
  ] as const;
  let left = seconds;
  const parts: string[] = [];
  for (const [name, size] of units) {
    const count = Math.floor(left / size);
    left %= size;
    if (count > 0) parts.push(`${count} ${name}${count === 1 ? "" : "s"}`);
  }
  return parts.slice(0, 2).join(", ") || "Less than a minute";
}

/** "Active now", "5 minutes ago", "3 days ago". The server notes use every 5 minutes. */
export function formatLastSeen(seconds: number) {
  const ago = Math.max(0, Date.now() / 1000 - seconds);
  if (ago < 10 * 60) return "Active now";
  const units = [
    ["day", 86_400],
    ["hour", 3600],
    ["minute", 60],
  ] as const;
  const [name, size] = units.find(([, size]) => ago >= size)!;
  const count = Math.floor(ago / size);
  return `${count} ${name}${count === 1 ? "" : "s"} ago`;
}
