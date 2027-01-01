"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";

type ProspectRow = {
  id: string;
  businessName: string;
  industry: string | null;
  website: string | null;
  verificationStatus: string;
  leadScore: number;
  qualificationStatus: string;
};

export function ResearchWorkspace({
  prospects,
  loadError,
  aiConfigured,
}: {
  prospects: ProspectRow[];
  loadError: boolean;
  aiConfigured: boolean;
}) {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function runResearch(prospectId: string, refresh = false) {
    setLoadingId(prospectId);
    setMessage("");
    const response = await fetch(`/api/research/prospect/${prospectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    });
    const body = await response.json().catch(() => ({ error: "Invalid research response." }));
    if (!response.ok) {
      setMessage(body.error ?? "Research could not be started.");
    } else if (body.job?.status === "completed") {
      setMessage(`Research completed${body.score != null ? ` with lead score ${body.score}` : ""}.`);
    } else {
      setMessage("Research job is still pending or running.");
    }
    setLoadingId(null);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Research Intelligence</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Evidence-backed prospect research and transparent lead scoring.
        </p>
      </div>

      {!aiConfigured ? (
        <div role="alert" className="rounded-lg border p-4 text-sm">
          AI research is not configured. Set <code>AI_PROVIDER_API_KEY</code>,{" "}
          <code>AI_PROVIDER_BASE_URL</code>, and <code>AI_PROVIDER_MODEL</code> server-side.
        </div>
      ) : null}

      {message ? <p role="status" className="text-sm">{message}</p> : null}

      {loadError ? (
        <p role="alert" className="text-sm text-destructive">Prospects could not be loaded.</p>
      ) : prospects.length === 0 ? (
        <div className="flex min-h-56 items-center justify-center rounded-lg border text-sm text-muted-foreground">
          No prospects are available for research.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                <th className="px-4 py-3 text-left">Prospect</th>
                <th className="px-4 py-3 text-left">Industry</th>
                <th className="px-4 py-3 text-left">Website</th>
                <th className="px-4 py-3 text-left">Verification</th>
                <th className="px-4 py-3 text-left">Score</th>
                <th className="px-4 py-3 text-left">Action</th>
              </tr>
            </thead>
            <tbody>
              {prospects.map((prospect) => (
                <tr key={prospect.id} className="border-b last:border-0">
                  <td className="px-4 py-3">
                    <Link href={`/crm/prospects/${prospect.id}`} className="font-medium hover:underline">
                      {prospect.businessName}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{prospect.industry ?? "-"}</td>
                  <td className="px-4 py-3">{prospect.website ?? "-"}</td>
                  <td className="px-4 py-3">{prospect.verificationStatus}</td>
                  <td className="px-4 py-3">{prospect.leadScore}</td>
                  <td className="px-4 py-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!aiConfigured || loadingId === prospect.id}
                      onClick={() => runResearch(prospect.id)}
                    >
                      {loadingId === prospect.id ? "Researching..." : "Research"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
