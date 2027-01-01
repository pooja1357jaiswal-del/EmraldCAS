"use client";

import { useActionState, useState } from "react";
import { Archive, Building2, CheckCircle2, Plus, Sparkles } from "lucide-react";
import {
  archiveBusinessProfileAction,
  saveBusinessProfileAction,
  type BusinessProfileActionState,
} from "@/app/(dashboard)/business-profile-actions";
import { switchBusinessUnitAction } from "@/app/(dashboard)/organization-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  BUSINESS_PROFILE_ONBOARDING_STEPS,
  BUSINESS_TYPES,
  type UniversalBusinessProfile,
} from "@/lib/business-profiles/types";

export type BusinessUnitRow = UniversalBusinessProfile;

export function BusinessUnitsManager({
  units,
  activeUnitId,
  canManage,
}: {
  units: UniversalBusinessProfile[];
  activeUnitId?: string | null;
  canManage: boolean;
}) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    activeUnitId ?? units[0]?.id ?? null,
  );
  const [mode, setMode] = useState<"list" | "onboarding">("list");
  const [stepIdx, setStepIdx] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [saveState, saveAction, saving] = useActionState<
    BusinessProfileActionState,
    FormData
  >(saveBusinessProfileAction, {});

  const selected = units.find((u) => u.id === selectedId) ?? null;
  const visible = units.filter((unit) =>
    `${unit.name} ${unit.industry ?? ""} ${unit.business_type ?? ""}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );

  const currentStep = BUSINESS_PROFILE_ONBOARDING_STEPS[stepIdx] ?? BUSINESS_PROFILE_ONBOARDING_STEPS[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Business Profiles</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Universal profiles for any business, brand, agency, clinic, or solo founder managed under your organization.
          </p>
        </div>
        {canManage ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={mode === "list" ? "default" : "outline"}
              onClick={() => setMode("list")}
            >
              All Profiles ({units.length})
            </Button>
            <Button
              size="sm"
              variant={mode === "onboarding" ? "default" : "outline"}
              onClick={() => {
                setSelectedId(null);
                setStepIdx(0);
                setMode("onboarding");
              }}
            >
              <Plus className="mr-1.5 size-4" />
              New Business Profile
            </Button>
          </div>
        ) : null}
      </div>

      {feedback ? (
        <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-2 text-xs">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-muted-foreground">
            Dismiss
          </button>
        </div>
      ) : null}

      {mode === "onboarding" ? (
        <div className="space-y-5 rounded-xl border bg-card/85 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Step {stepIdx + 1} of {BUSINESS_PROFILE_ONBOARDING_STEPS.length} ·{" "}
                {currentStep.optional ? "Optional" : "Required"}
              </p>
              <h2 className="text-lg font-semibold">{currentStep.title}</h2>
            </div>
            {selected ? (
              <Badge variant="outline">
                {selected.onboarding_completion_percent}% complete
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {BUSINESS_PROFILE_ONBOARDING_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIdx(idx)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                  idx === stepIdx
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background/50 text-muted-foreground hover:text-foreground"
                }`}
              >
                {idx + 1}. {s.title}
              </button>
            ))}
          </div>

          <form action={saveAction} className="space-y-4">
            <input type="hidden" name="profileId" value={selected?.id ?? ""} />
            <input type="hidden" name="completedStepId" value={currentStep.id} />

            {saveState.error ? (
              <p className="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {saveState.error}
              </p>
            ) : null}
            {saveState.success ? (
              <p className="rounded border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-primary">
                {saveState.success}
              </p>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Business / Profile Name *</Label>
                <Input
                  name="name"
                  required
                  defaultValue={selected?.name ?? ""}
                  placeholder="e.g., Acme Consulting Group"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Business Type</Label>
                <select
                  name="businessType"
                  defaultValue={selected?.business_type ?? "Agency"}
                  className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
                >
                  {BUSINESS_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Industry</Label>
                <Input name="industry" defaultValue={selected?.industry ?? ""} placeholder="e.g., B2B SaaS, Healthcare, Solar" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Niche</Label>
                <Input name="niche" defaultValue={selected?.niche ?? ""} placeholder="e.g., Dental Clinics, Commercial EPC" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Website</Label>
                <Input name="website" defaultValue={selected?.website ?? ""} placeholder="https://..." />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Time zone & Currency</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Input name="timezone" defaultValue={selected?.timezone ?? "UTC"} placeholder="UTC / Asia/Kolkata" />
                  <Input name="currency" defaultValue={selected?.currency ?? "USD"} placeholder="USD / INR" />
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs">Description</Label>
                <Textarea name="description" rows={2} defaultValue={selected?.description ?? ""} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Target Market & Customer Type</Label>
                <Input name="targetMarket" defaultValue={selected?.target_market ?? ""} placeholder="e.g., SMB & Mid-market B2B" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Brand Voice / Tone</Label>
                <Input
                  name="brandTone"
                  defaultValue={String((selected?.brand_voice as { tone?: string } | undefined)?.tone ?? "")}
                  placeholder="Consultative, transparent, concise"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs">AI Business Context Instructions</Label>
                <Textarea
                  name="aiInstructions"
                  rows={2}
                  defaultValue={selected?.ai_instructions ?? ""}
                  placeholder="Instructions used by AI across outreach, proposals, and conversation intelligence."
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Approved Claims (comma/line separated)</Label>
                <Textarea
                  name="approvedClaimsText"
                  rows={2}
                  defaultValue={(selected?.approved_claims ?? []).join("\n")}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Prohibited Claims (comma/line separated)</Label>
                <Textarea
                  name="prohibitedClaimsText"
                  rows={2}
                  defaultValue={(selected?.prohibited_claims ?? []).join("\n")}
                  placeholder="e.g., Guaranteed ROI, Unverified revenue promises"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
              <div className="flex gap-2">
                {stepIdx > 0 ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setStepIdx((i) => i - 1)}>
                    Previous
                  </Button>
                ) : null}
                {currentStep.optional && stepIdx < BUSINESS_PROFILE_ONBOARDING_STEPS.length - 1 ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setStepIdx((i) => i + 1)}>
                    Skip optional step
                  </Button>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? "Saving..." : "Save Progress"}
                </Button>
                {stepIdx < BUSINESS_PROFILE_ONBOARDING_STEPS.length - 1 ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setStepIdx((i) => i + 1)}>
                    Next Step
                  </Button>
                ) : null}
              </div>
            </div>
          </form>
        </div>
      ) : (
        <>
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search business profiles by name, industry, or type..."
            className="max-w-md"
          />

          {visible.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed p-8 text-center">
              <Building2 className="mb-2 size-8 text-muted-foreground" />
              <p className="text-sm font-medium">No business profiles configured</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Create a Universal Business Profile for any brand, company, or practice.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((unit) => {
                const isActive = unit.id === activeUnitId;
                return (
                  <article
                    key={unit.id}
                    className={`space-y-3 rounded-xl border bg-card/80 p-5 ${
                      isActive ? "border-primary shadow-sm" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-semibold">{unit.name}</h2>
                          {isActive ? (
                            <Badge variant="default" className="text-[10px]">
                              <CheckCircle2 className="mr-1 size-3" /> Active
                            </Badge>
                          ) : null}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {[unit.business_type, unit.industry, unit.niche].filter(Boolean).join(" · ") || "General profile"}
                        </p>
                      </div>
                      <Badge variant="outline" className="capitalize">
                        {unit.status}
                      </Badge>
                    </div>

                    <div className="text-xs text-muted-foreground">
                      <span>{unit.currency} · {unit.timezone}</span>
                      <span className="ml-2">· Onboarding {unit.onboarding_completion_percent ?? 0}%</span>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      {!isActive && unit.status === "active" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={async () => {
                            const res = await switchBusinessUnitAction(unit.id);
                            setFeedback(res.error ?? res.success ?? null);
                          }}
                        >
                          Switch Active
                        </Button>
                      ) : null}
                      {canManage ? (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => {
                              setSelectedId(unit.id);
                              setStepIdx(0);
                              setMode("onboarding");
                            }}
                          >
                            <Sparkles className="mr-1 size-3" /> Edit / Context
                          </Button>
                          {unit.status !== "archived" ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs text-muted-foreground"
                              onClick={async () => {
                                const res = await archiveBusinessProfileAction(unit.id);
                                setFeedback(res.error ?? res.success ?? null);
                              }}
                            >
                              <Archive className="mr-1 size-3" /> Archive
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
