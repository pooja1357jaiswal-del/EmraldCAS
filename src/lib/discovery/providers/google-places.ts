import { z } from "zod";
import type { DiscoveryProvider } from "../provider-interface";
import type { DiscoverySearchInput, DiscoveryResult } from "../types";

const placeSchema = z.object({
  id: z.string(),
  displayName: z.object({ text: z.string() }).optional(),
  primaryTypeDisplayName: z.object({ text: z.string() }).optional(),
  formattedAddress: z.string().optional(),
  addressComponents: z
    .array(
      z.object({
        longText: z.string().optional(),
        shortText: z.string().optional(),
        types: z.array(z.string()),
      }),
    )
    .optional(),
  websiteUri: z.string().optional(),
  internationalPhoneNumber: z.string().optional(),
  rating: z.number().optional(),
});

const textSearchResponseSchema = z.object({
  places: z.array(placeSchema).optional(),
  nextPageToken: z.string().optional(),
});

function addressComponent(
  place: z.infer<typeof placeSchema>,
  type: string,
) {
  return place.addressComponents?.find((component) =>
    component.types.includes(type),
  )?.longText ?? null;
}

export class GooglePlacesDiscoveryProvider implements DiscoveryProvider {
  readonly name = "google_places" as const;

  constructor(private readonly apiKey: string) {}

  async search(input: DiscoverySearchInput) {
    const parts = [
      input.keyword,
      input.industry,
      input.city,
      input.state,
      input.country,
    ].filter(Boolean);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);

    try {
      const response = await fetch(
        "https://places.googleapis.com/v1/places:searchText",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": this.apiKey,
            "X-Goog-FieldMask":
              "places.id,places.displayName,places.primaryTypeDisplayName,places.formattedAddress,places.addressComponents,places.websiteUri,places.internationalPhoneNumber,places.rating,nextPageToken",
          },
          body: JSON.stringify({
            textQuery: parts.join(", "),
            pageSize: 20,
            ...(input.pageToken ? { pageToken: input.pageToken } : {}),
          }),
          signal: controller.signal,
          cache: "no-store",
        },
      );

      if (!response.ok) {
        const providerMessage = await response.text();
        throw new Error(
          `Google Places returned HTTP ${response.status}${providerMessage ? ": provider request failed" : "."}`,
        );
      }

      const parsed = textSearchResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw new Error("Google Places returned an unexpected response.");
      }

      const results: DiscoveryResult[] = (parsed.data.places ?? [])
        .filter((place) => !input.websiteRequired || Boolean(place.websiteUri))
        .map((place) => {
          const city =
            addressComponent(place, "locality") ??
            addressComponent(place, "administrative_area_level_2");
          const state = addressComponent(place, "administrative_area_level_1");
          const country = addressComponent(place, "country");

          return {
            provider: "google_places" as const,
            externalPlaceId: place.id,
            businessName: place.displayName?.text ?? "Unnamed place",
            category: place.primaryTypeDisplayName?.text ?? null,
            address: place.formattedAddress ?? null,
            city,
            state,
            country,
            website: place.websiteUri ?? null,
            phone: place.internationalPhoneNumber ?? null,
            rating: place.rating ?? null,
            sourceUrl: `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(place.id)}`,
            rawProviderData: place as unknown as Record<string, unknown>,
          };
        });

      return {
        results,
        nextPageToken: parsed.data.nextPageToken ?? null,
        rawRequestLabel: parts.join(", "),
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
