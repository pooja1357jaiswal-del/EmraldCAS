import type {
  DiscoveryProviderResponse,
  DiscoverySearchInput,
} from "./types";

export interface DiscoveryProvider {
  readonly name: "google_places";
  search(input: DiscoverySearchInput): Promise<DiscoveryProviderResponse>;
}
