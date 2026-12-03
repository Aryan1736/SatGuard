const DEFAULT_API_BASE_URL = "/api";

/**
 * Normalize the configured API base URL by trimming whitespace and trailing slashes.
 * Falls back to `/api` (proxied in Vite dev) when VITE_API_BASE_URL is unset or blank.
 */
export function normalizeApiBaseUrl(rawValue: string | undefined): string {
  const trimmed = rawValue?.trim() ?? "";
  if (!trimmed) {
    return DEFAULT_API_BASE_URL;
  }
  const withoutTrailingSlashes = trimmed.replace(/\/+$/, "");
  return withoutTrailingSlashes || "/";
}

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
