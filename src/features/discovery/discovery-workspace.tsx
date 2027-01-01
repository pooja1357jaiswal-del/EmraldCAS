"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type DiscoveryRow = {
  id: string;
  provider: "google_places";
  external_place_id: string | null;
  business_name: string;
  category: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  website: string | null;
  phone: string | null;
  rating: number | null;
  source_url: string | null;
  discovered_at: string;
  imported_prospect_id: string | null;
  existing_crm_prospect_id: string | null;
};

export function DiscoveryWorkspace({
  keyConfigured,
}: {
  keyConfigured: boolean;
}) {
  const [results, setResults] = useState<DiscoveryRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [summary, setSummary] = useState("");
  const [resultSummary, setResultSummary] = useState<{
    existingMatches: number;
    missingWebsite: number;
    missingPhone: number;
  } | null>(null);

  async function runSearch(formData: FormData) {
    setLoading(true);
    setMessage("");
    setSummary("");
    setResults([]);
    setSelected(new Set());
    setResultSummary(null);

    const payload = {
      keyword: String(formData.get("keyword") ?? ""),
      industry: String(formData.get("industry") ?? ""),
      country: String(formData.get("country") ?? ""),
      state: String(formData.get("state") ?? ""),
      city: String(formData.get("city") ?? ""),
      websiteRequired: formData.get("websiteRequired") === "true",
    };

    const response = await fetch("/api/discovery/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => ({ error: "Invalid provider response." }));

    if (!response.ok) {
      setMessage(body.error ?? "Discovery search failed.");
      setLoading(false);
      return;
    }

    setSummary(
      `${body.totalResults ?? 0} genuine provider result(s) returned. No records are imported until you confirm.`,
    );

    const resultsResponse = await fetch(
      `/api/discovery/results?searchId=${encodeURIComponent(body.searchId)}`,
    );
    const resultBody = await resultsResponse.json().catch(() => ({ results: [] }));
    if (resultsResponse.ok) {
      setResults(resultBody.results ?? []);
      setResultSummary(resultBody.summary ?? null);
    } else {
      setMessage(resultBody.error ?? "Discovery results could not be loaded.");
    }
    setLoading(false);
  }

  async function importSelected() {
    if (selected.size === 0) {
      setMessage("Select at least one discovery result.");
      return;
    }
    setLoading(true);
    setMessage("");

    const response = await fetch("/api/discovery/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resultIds: [...selected] }),
    });
    const body = await response.json().catch(() => ({ error: "Invalid import response." }));

    if (!response.ok) {
      setMessage(body.error ?? "Prospects could not be imported.");
    } else {
      setMessage(
        `Import complete: ${body.imported} imported, ${body.duplicates} duplicates skipped, ${body.failed} failed.`,
      );
      setResults((current) =>
        current.map((result) =>
          body.importedResultIds?.includes(result.id)
            ? { ...result, imported_prospect_id: "imported" }
            : result,
        ),
      );
    }
    setLoading(false);
  }

  function toggleSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Prospect Discovery</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Search authorized business data providers and review results before CRM import.
        </p>
      </div>

      {!keyConfigured ? (
        <div role="alert" className="rounded-lg border p-4 text-sm">
          Google Places discovery is not configured. Set <code>GOOGLE_MAPS_API_KEY</code> server-side
          before starting a live search. No fake results are shown.
        </div>
      ) : null}

      <form action={runSearch} className="grid gap-4 rounded-lg border bg-card p-5 md:grid-cols-2">
        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="keyword">Search keyword</Label>
          <Input id="keyword" name="keyword" placeholder="Software company" required />
        </div>
        <SearchField label="Industry / category" name="industry" />
        <SearchField label="Country" name="country" />
        <SearchField label="State" name="state" />
        <SearchField label="City" name="city" />
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <input type="checkbox" name="websiteRequired" value="true" />
          Only results with websites
        </label>
        <Button type="submit" className="md:w-fit" disabled={loading || !keyConfigured}>
          {loading ? "Searching..." : "Start discovery"}
        </Button>
      </form>

      {summary ? <p role="status" className="text-sm">{summary}</p> : null}
      {resultSummary ? (
        <p className="text-sm text-muted-foreground">
          Existing CRM matches: {resultSummary.existingMatches} • Missing website: {resultSummary.missingWebsite} • Missing phone: {resultSummary.missingPhone}
        </p>
      ) : null}
      {message ? <p role="alert" className="text-sm text-destructive">{message}</p> : null}

      {results.length > 0 ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{selected.size} selected</p>
            <Button type="button" variant="outline" onClick={importSelected} disabled={loading}>
              Import selected
            </Button>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  <th className="px-4 py-3 text-left"><span className="sr-only">Select</span></th>
                  <th className="px-4 py-3 text-left">Business</th>
                  <th className="px-4 py-3 text-left">Category</th>
                  <th className="px-4 py-3 text-left">Address</th>
                  <th className="px-4 py-3 text-left">Website</th>
                  <th className="px-4 py-3 text-left">Phone</th>
                  <th className="px-4 py-3 text-left">Rating</th>
                  <th className="px-4 py-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {results.map((result) => (
                  <tr key={result.id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(result.id)}
                        onChange={() => toggleSelected(result.id)}
                        disabled={Boolean(result.imported_prospect_id)}
                        aria-label={`Select ${result.business_name}`}
                      />
                    </td>
                    <td className="px-4 py-3 font-medium">{result.business_name}</td>
                    <td className="px-4 py-3">{result.category ?? "-"}</td>
                    <td className="px-4 py-3">{result.address ?? "-"}</td>
                    <td className="px-4 py-3">{result.website ?? "-"}</td>
                    <td className="px-4 py-3">{result.phone ?? "-"}</td>
                    <td className="px-4 py-3">{result.rating ?? "-"}</td>
                    <td className="px-4 py-3">
                      {result.imported_prospect_id
                        ? "Imported"
                        : result.existing_crm_prospect_id
                          ? "Possible duplicate"
                          : "Ready"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SearchField({ label, name }: { label: string; name: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} />
    </div>
  );
}
