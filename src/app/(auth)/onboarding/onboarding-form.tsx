"use client";

import { useActionState, useState } from "react";
import { ArrowLeft, Building2, Phone, ShieldCheck } from "lucide-react";
import { logoutAction, onboardingAction, type AuthActionState } from "../auth-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

export function OnboardingForm({ userEmail }: { userEmail?: string }) {
  const [state, formAction, pending] = useActionState<
    AuthActionState,
    FormData
  >(onboardingAction, {});

  const [orgName, setOrgName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [logoName, setLogoName] = useState<string | null>(null);

  return (
    <div className="min-h-screen bg-[#090e1a] text-slate-100 flex flex-col">
      {/* Top header */}
      <header className="flex h-14 items-center justify-between border-b border-slate-800/80 px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
            EC
          </span>
          <span className="text-sm font-semibold tracking-wide">EMRALD CAS</span>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-400">
          {userEmail ? (
            <span>
              Signed in as <strong className="text-slate-200 font-medium">{userEmail}</strong>
            </span>
          ) : null}
          <form action={logoutAction}>
            <button
              type="submit"
              className="text-slate-300 hover:text-white transition-colors"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      {/* Main centered setup */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-[520px] space-y-5">
          {/* Step indicator */}
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-medium text-slate-200">
              <span className="flex size-5 items-center justify-center rounded-full bg-blue-600 text-[11px] font-semibold text-white">
                1
              </span>
              Organization details
            </div>
            <span className="text-slate-400">Step 1 of 2</span>
          </div>

          {/* Setup Card */}
          <div className="rounded-xl border border-slate-800 bg-[#111827]/95 p-7 shadow-2xl">
            <h1 className="text-xl font-semibold tracking-tight text-white">
              Set up your organization
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Create your organization&apos;s workspace to begin managing your operations.
            </p>

            <form action={formAction} className="mt-6 space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="organizationName" className="text-xs font-medium text-slate-200">
                  Organization / Company Name <span className="text-rose-400">*</span>
                </Label>
                <Input
                  id="organizationName"
                  name="organizationName"
                  autoComplete="organization"
                  placeholder="e.g., Emrald Technologies"
                  value={orgName}
                  onChange={(e) => {
                    const next = e.target.value;
                    setOrgName(next);
                    if (!slugEdited) setSlug(slugify(next));
                  }}
                  required
                  className="h-10 border-slate-700/80 bg-[#0b1120] text-slate-100 placeholder:text-slate-500"
                />
                <p className="text-[11px] text-slate-400">
                  This is your primary organization name across workspaces and member invitations.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="slug" className="text-xs font-medium text-slate-200">
                  Organization Slug <span className="text-rose-400">*</span>
                </Label>
                <div className="flex h-10 overflow-hidden rounded-md border border-slate-700/80 bg-[#0b1120]">
                  <span className="flex items-center border-r border-slate-700/80 bg-slate-900/70 px-3 font-mono text-xs text-slate-400">
                    emraldcas.com/
                  </span>
                  <input
                    id="slug"
                    name="slug"
                    value={slug}
                    onChange={(e) => {
                      setSlugEdited(true);
                      setSlug(slugify(e.target.value));
                    }}
                    placeholder="emrald-technologies"
                    className="flex-1 bg-transparent px-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                    required
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Unique URL identifier using lowercase letters, numbers, and hyphens.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="phone" className="text-xs font-medium text-slate-200">
                  Phone Number <span className="text-slate-400 font-normal">(Optional)</span>
                </Label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-3 size-4 text-slate-500" />
                  <Input
                    id="phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+91 98765 43210"
                    className="h-10 border-slate-700/80 bg-[#0b1120] pl-9 text-slate-100 placeholder:text-slate-500"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Primary administrative contact number for verification and support.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-slate-200">
                  Organization Logo <span className="text-slate-400 font-normal">(Optional)</span>
                </Label>
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-slate-700/80 bg-[#0b1120]/70 p-3.5 hover:border-slate-600 transition-colors">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-400">
                      <Building2 className="size-4" />
                    </span>
                    <div>
                      <p className="text-xs font-medium text-slate-200">
                        {logoName ?? "Upload company mark"}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        PNG, JPG, or SVG up to 2MB (256×256 recommended)
                      </p>
                    </div>
                  </div>
                  <span className="rounded-md border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200">
                    Choose file
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml"
                    className="sr-only"
                    onChange={(e) => setLogoName(e.target.files?.[0]?.name ?? null)}
                  />
                </label>
              </div>

              {state.error ? (
                <p role="alert" className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {state.error}
                </p>
              ) : null}
              {state.fieldErrors ? (
                <div role="alert" className="space-y-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {Object.entries(state.fieldErrors).flatMap(([field, messages]) =>
                    messages.map((message) => (
                      <p key={`${field}-${message}`}>{message}</p>
                    )),
                  )}
                </div>
              ) : null}

              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => window.history.back()}
                  className="border-slate-700 bg-slate-900/60 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <ArrowLeft className="mr-1.5 size-3.5" />
                  Back
                </Button>
                <Button
                  type="submit"
                  disabled={pending}
                  className="bg-blue-600 text-white hover:bg-blue-500 px-5"
                >
                  {pending ? "Creating Organization..." : "Create Organization"}
                </Button>
              </div>
            </form>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="size-3.5 text-emerald-400" />
            Protected by organization-scoped Row Level Security
          </p>
        </div>
      </main>
    </div>
  );
}
