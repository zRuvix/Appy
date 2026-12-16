import { clearSnapshot } from "./people-snapshot";

/** Calls the app's API and throws an error with a readable message. */
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Error("You seem to be offline. Check your connection.");
  });

  if (response.status === 401 && path !== "/api/session") {
    clearSnapshot();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/unlock");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(result?.error ?? `Request failed (${response.status}).`);
  }
  return result as T;
}

export const fileUrl = (
  id: string,
  variant: "original" | "preview" | "thumb",
) => `/api/files/${id}/${variant}`;
