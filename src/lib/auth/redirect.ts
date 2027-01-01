export function safeRedirectPath(value: string | null, fallback = "/") {
  if (!value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  if (value.includes("\\") || value.includes("\r") || value.includes("\n")) {
    return fallback;
  }
  return value;
}
