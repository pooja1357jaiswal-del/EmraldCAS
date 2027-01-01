import { z } from "zod";
import { discoverySearchSchema } from "./schemas";
import { GooglePlacesDiscoveryProvider } from "./providers/google-places";
import type { DiscoveryProviderResponse } from "./types";

export type DiscoveryServiceResult =
  | {
      ok: true;
      data: DiscoveryProviderResponse;
    }
  | {
      ok: false;
      error: string;
    };

export async function runDiscoverySearch(
  input: z.infer<typeof discoverySearchSchema>,
): Promise<DiscoveryServiceResult> {
  const parsed = discoverySearchSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid discovery search.",
    };
  }

  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      error:
        "Google Places discovery is not configured. Set GOOGLE_MAPS_API_KEY server-side.",
    };
  }

  try {
    const provider = new GooglePlacesDiscoveryProvider(apiKey);
    return {
      ok: true,
      data: await provider.search(parsed.data),
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return {
        ok: false,
        error: "Google Places did not respond before the timeout.",
      };
    }
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Discovery provider request failed.",
    };
  }
}
