export type DiscoverySearchInput = {
  keyword: string;
  industry?: string;
  country?: string;
  state?: string;
  city?: string;
  websiteRequired?: boolean;
  pageToken?: string;
};

export type DiscoveryResult = {
  provider: "google_places";
  externalPlaceId: string;
  businessName: string;
  category: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  website: string | null;
  phone: string | null;
  rating: number | null;
  sourceUrl: string;
  rawProviderData: Record<string, unknown>;
};

export type DiscoveryProviderResponse = {
  results: DiscoveryResult[];
  nextPageToken: string | null;
  rawRequestLabel: string;
};
