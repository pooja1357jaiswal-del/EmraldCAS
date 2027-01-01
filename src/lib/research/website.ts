import "server-only";

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function isPrivateAddress(address: string) {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a === 0 ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (isIP(address) === 6) {
    const normalized = address.toLowerCase();
    return (
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb")
    );
  }
  return true;
}

export function validatePublicWebsiteUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false as const, error: "Invalid website URL." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false as const, error: "Only HTTP and HTTPS websites are allowed." };
  }
  if (url.username || url.password) {
    return { ok: false as const, error: "Website credentials are not allowed." };
  }
  if (url.hostname === "localhost" || url.hostname.endsWith(".localhost")) {
    return { ok: false as const, error: "Private or local network addresses are blocked." };
  }
  if (isIP(url.hostname) && isPrivateAddress(url.hostname)) {
    return { ok: false as const, error: "Private or local network addresses are blocked." };
  }
  return { ok: true as const, url };
}

export async function fetchPublicWebsite(value: string, maxBytes = 1_000_000) {
  const validation = validatePublicWebsiteUrl(value);
  if (!validation.ok) return validation;

  try {
    const addresses = await lookup(validation.url.hostname, { all: true });
    if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) {
      return {
        ok: false as const,
        error: "The website resolves to a private or local network address.",
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(validation.url, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "EMRALD-CAS-Research/1.0" },
        cache: "no-store",
      });

      if (response.status >= 300 && response.status < 400) {
        return { ok: false as const, error: "Website redirects are not followed automatically." };
      }
      if (!response.ok) {
        return { ok: false as const, error: `Website returned HTTP ${response.status}.` };
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("text/html") && !contentType.includes("text/plain")) {
        return { ok: false as const, error: "Unsupported website content type." };
      }

      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > maxBytes) {
        return { ok: false as const, error: "Website response exceeded the size limit." };
      }

      return {
        ok: true as const,
        text: new TextDecoder("utf-8", { fatal: false }).decode(buffer),
        contentType,
      };
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false as const, error: "Website request timed out." };
    }
    return { ok: false as const, error: "Website could not be retrieved." };
  }
}
