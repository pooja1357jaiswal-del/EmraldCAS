"use client";

import { useActionState, useMemo, useState } from "react";
import {
  saveDraftAsTemplateAction,
  saveOutreachDraftAction,
  submitApprovalDecisionAction,
  updateCommunicationPreferenceAction,
  type OutreachActionState,
} from "@/app/(dashboard)/outreach-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { OutreachChannel, VoiceScript } from "@/lib/outreach/types";
import type {
  CommunicationPrefRow,
  OutreachCampaignRow,
  OutreachContactRow,
  OutreachMessageRow,
  OutreachProspectRow,
  OutreachTemplateOption,
} from "./types";

export function OutreachComposerPanel({
  prospects,
  contacts,
  campaigns,
  templates,
  preferences,
  aiConfigured,
  initialProspectId,
  editingMessage,
  onClearEdit,
}: {
  prospects: OutreachProspectRow[];
  contacts: OutreachContactRow[];
  campaigns: OutreachCampaignRow[];
  templates: OutreachTemplateOption[];
  preferences: CommunicationPrefRow[];
  aiConfigured: boolean;
  initialProspectId?: string;
  editingMessage: OutreachMessageRow | null;
  onClearEdit: () => void;
}) {
  const [prospectId, setProspectId] = useState(
    editingMessage?.prospect_id ?? initialProspectId ?? prospects[0]?.id ?? "",
  );
  const [contactId, setContactId] = useState(editingMessage?.contact_id ?? "");
  const [campaignId, setCampaignId] = useState(editingMessage?.campaign_id ?? "");
  const [templateId, setTemplateId] = useState(editingMessage?.template_id ?? "");
  const [channel, setChannel] = useState<OutreachChannel>(
    editingMessage?.channel ?? "whatsapp",
  );
  const [tone, setTone] = useState(editingMessage?.tone ?? "consultative");
  const [cta, setCta] = useState(editingMessage?.cta ?? "");
  const [subject, setSubject] = useState(editingMessage?.subject ?? "");
  const [body, setBody] = useState(editingMessage?.body ?? "");
  const [voiceScript, setVoiceScript] = useState<VoiceScript | null>(
    editingMessage?.voice_script ?? null,
  );
  const [linkedinSubtype, setLinkedinSubtype] = useState<
    "connection_request" | "post_connection_follow_up"
  >("connection_request");
  const [customInstructions, setCustomInstructions] = useState("");
  const [variantLabel, setVariantLabel] = useState(
    editingMessage?.variant_label ?? "v1",
  );
  const [savedMessageId, setSavedMessageId] = useState(
    editingMessage?.id ?? "",
  );
  const [evidenceSummary, setEvidenceSummary] = useState<{
    usedFacts: string[];
    usedResearchEvidence: string[];
    usedKnowledgeTitles: string[];
    evidenceCaveats: string[];
  } | null>(null);
  const [genLoading, setGenLoading] = useState(false);
  const [genStatus, setGenStatus] = useState("");
  const [templateName, setTemplateName] = useState("");

  const [saveState, saveAction, saving] =
    useActionState<OutreachActionState, FormData>(saveOutreachDraftAction, {});
  const [prefState, prefAction, savingPref] =
    useActionState<OutreachActionState, FormData>(
      updateCommunicationPreferenceAction,
      {},
    );

  const prospectContacts = useMemo(
    () => contacts.filter((c) => c.prospect_id === prospectId),
    [contacts, prospectId],
  );

  const activePref = useMemo(
    () =>
      preferences.find(
        (p) =>
          p.prospect_id === prospectId &&
          (p.channel === channel || p.channel === "all"),
      ) ?? null,
    [preferences, prospectId, channel],
  );

  async function runAiGeneration(
    mode:
      | "generate"
      | "regenerate"
      | "shorten"
      | "change_tone"
      | "change_cta"
      | "alternative_version",
  ) {
    if (!prospectId) {
      setGenStatus("Select a prospect first.");
      return;
    }
    setGenLoading(true);
    setGenStatus("");

    try {
      const res = await fetch("/api/outreach/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prospectId,
          contactId: contactId || undefined,
          campaignId: campaignId || undefined,
          templateId: templateId || undefined,
          parentMessageId:
            mode === "alternative_version" && savedMessageId
              ? savedMessageId
              : undefined,
          channel,
          tone,
          customCta: cta || undefined,
          customInstructions: customInstructions || undefined,
          linkedinSubtype:
            channel === "linkedin" ? linkedinSubtype : undefined,
          mode,
          existingSubject: subject || undefined,
          existingBody: body || undefined,
        }),
      });
      const data = await res.json().catch(() => ({ error: "Invalid response." }));
      if (!res.ok) {
        setGenStatus(data.error ?? "Generation failed.");
      } else {
        setSubject(data.draft?.subject ?? "");
        setBody(data.draft?.body ?? "");
        setCta(data.draft?.cta ?? cta);
        setVoiceScript(data.draft?.voiceScript ?? null);
        setSavedMessageId(data.messageId ?? "");
        if (mode === "alternative_version") setVariantLabel("alt");
        setEvidenceSummary({
          usedFacts: data.draft?.usedFacts ?? [],
          usedResearchEvidence: data.draft?.usedResearchEvidence ?? [],
          usedKnowledgeTitles: data.draft?.usedKnowledgeTitles ?? [],
          evidenceCaveats: data.draft?.evidenceCaveats ?? [],
        });
        setGenStatus(
          `Generated and saved as Draft (${data.model}). Review carefully and submit for approval before sending.`,
        );
      }
    } catch {
      setGenStatus("Network error while generating message.");
    } finally {
      setGenLoading(false);
    }
  }

  async function handleSubmitForApproval() {
    if (!savedMessageId) {
      setGenStatus("Save the draft first before submitting for approval.");
      return;
    }
    const res = await submitApprovalDecisionAction({
      messageIds: [savedMessageId],
      decision: "submit",
    });
    setGenStatus(res.success ?? res.error ?? "");
  }

  async function handleSaveAsTemplate() {
    const res = await saveDraftAsTemplateAction({
      title: templateName || `${channel.toUpperCase()} Outreach Template`,
      channel,
      body,
    });
    setGenStatus(res.success ?? res.error ?? "");
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4 rounded-lg border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              {editingMessage ? "Edit Outreach Draft" : "Personalized Message Composer"}
            </h2>
            <p className="text-xs text-muted-foreground">
              All AI and manual drafts start as <strong>Draft</strong> and require explicit human approval before sending.
            </p>
          </div>
          {editingMessage ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setSavedMessageId("");
                onClearEdit();
              }}
            >
              New draft
            </Button>
          ) : null}
        </div>

        {!aiConfigured ? (
          <div role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
            AI provider keys are not configured. You can compose or apply templates manually and submit them for human approval.
          </div>
        ) : null}

        <form action={saveAction} className="space-y-3">
          <input type="hidden" name="messageId" value={savedMessageId} />
          <input type="hidden" name="variantLabel" value={variantLabel} />
          <input
            type="hidden"
            name="voiceScriptJson"
            value={voiceScript ? JSON.stringify(voiceScript) : ""}
          />

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="comp-prospect">Prospect</Label>
              <select
                id="comp-prospect"
                name="prospectId"
                value={prospectId}
                onChange={(e) => {
                  setProspectId(e.target.value);
                  setContactId("");
                }}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                required
              >
                <option value="">Select prospect...</option>
                {prospects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.business_name} (Score {p.lead_score})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="comp-contact">Decision maker / Contact</Label>
              <select
                id="comp-contact"
                name="contactId"
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">Business primary contact</option>
                {prospectContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} {c.designation ? `(${c.designation})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="comp-channel">Channel</Label>
              <select
                id="comp-channel"
                name="channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value as OutreachChannel)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="email">Email</option>
                <option value="linkedin">LinkedIn</option>
                <option value="instagram">Instagram</option>
                <option value="voice">Voice Calling Script</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="comp-tone">Tone</Label>
              <select
                id="comp-tone"
                name="tone"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="consultative">Consultative</option>
                <option value="concise">Concise</option>
                <option value="executive">Executive</option>
                <option value="friendly">Friendly</option>
                <option value="direct">Direct</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="comp-campaign">Campaign (optional)</Label>
              <select
                id="comp-campaign"
                name="campaignId"
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">Standalone 1:1 outreach</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.channel})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="comp-template">Base template (optional)</Label>
              <select
                id="comp-template"
                name="templateId"
                value={templateId}
                onChange={(e) => {
                  const id = e.target.value;
                  setTemplateId(id);
                  const tpl = templates.find((t) => t.id === id);
                  if (tpl && !body.trim()) setBody(tpl.template_text);
                }}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">No base template</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.channel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {channel === "linkedin" ? (
            <div className="space-y-1.5">
              <Label htmlFor="comp-li-sub">LinkedIn message type</Label>
              <select
                id="comp-li-sub"
                value={linkedinSubtype}
                onChange={(e) =>
                  setLinkedinSubtype(
                    e.target.value as
                      | "connection_request"
                      | "post_connection_follow_up",
                  )
                }
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="connection_request">Connection request</option>
                <option value="post_connection_follow_up">
                  Follow-up after connection
                </option>
              </select>
            </div>
          ) : null}

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="comp-cta">Call to action (CTA)</Label>
              <Input
                id="comp-cta"
                name="cta"
                value={cta}
                onChange={(e) => setCta(e.target.value)}
                placeholder="e.g., Open to a 10-minute walkthrough this Thursday?"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="comp-notes">AI guidance (optional)</Label>
              <Input
                id="comp-notes"
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="Mention only verified website speed findings"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-y py-3">
            <Button
              type="button"
              size="sm"
              disabled={genLoading || !aiConfigured || !prospectId}
              onClick={() => runAiGeneration("generate")}
            >
              {genLoading ? "Generating..." : "Generate AI draft"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={genLoading || !aiConfigured || !body}
              onClick={() => runAiGeneration("regenerate")}
            >
              Regenerate
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={genLoading || !aiConfigured || !body}
              onClick={() => runAiGeneration("shorten")}
            >
              Shorten
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={genLoading || !aiConfigured || !body}
              onClick={() => runAiGeneration("change_tone")}
            >
              Apply tone
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={genLoading || !aiConfigured || !body}
              onClick={() => runAiGeneration("change_cta")}
            >
              Update CTA
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={genLoading || !aiConfigured || !body}
              onClick={() => runAiGeneration("alternative_version")}
            >
              Alternative version
            </Button>
          </div>

          {channel === "email" ? (
            <div className="space-y-1.5">
              <Label htmlFor="comp-subject">Email subject line</Label>
              <Input
                id="comp-subject"
                name="subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Personalized subject line..."
              />
            </div>
          ) : (
            <input type="hidden" name="subject" value="" />
          )}

          <div className="space-y-1.5">
            <Label htmlFor="comp-body">
              {channel === "voice"
                ? "Voice call summary / talk track"
                : "Message body"}
            </Label>
            <Textarea
              id="comp-body"
              name="body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="min-h-44"
              required
            />
          </div>

          {voiceScript ? (
            <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-xs">
              <p className="font-semibold">Structured Voice Script</p>
              <p><strong>Opening:</strong> {voiceScript.openingScript}</p>
              <p><strong>Reason:</strong> {voiceScript.reasonForCalling}</p>
              {voiceScript.discoveryQuestions.length > 0 ? (
                <div>
                  <strong>Discovery questions:</strong>
                  <ul className="list-disc pl-4">
                    {voiceScript.discoveryQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {voiceScript.qualificationQuestions.length > 0 ? (
                <div>
                  <strong>Qualification questions:</strong>
                  <ul className="list-disc pl-4">
                    {voiceScript.qualificationQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p><strong>Meeting request:</strong> {voiceScript.meetingRequest}</p>
            </div>
          ) : null}

          {genStatus ? (
            <p role="status" className="text-xs text-muted-foreground">
              {genStatus}
            </p>
          ) : null}
          {saveState.error ? (
            <p role="alert" className="text-xs text-destructive">
              {saveState.error}
            </p>
          ) : null}
          {saveState.success ? (
            <p role="status" className="text-xs">
              {saveState.success}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={saving || !prospectId}>
              {saving ? "Saving draft..." : "Save as Draft"}
            </Button>
            {savedMessageId ? (
              <Button
                type="button"
                variant="outline"
                onClick={handleSubmitForApproval}
              >
                Submit for Approval
              </Button>
            ) : null}
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <Input
            placeholder="Template name..."
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            className="max-w-xs"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!body.trim()}
            onClick={handleSaveAsTemplate}
          >
            Save as reusable template
          </Button>
        </div>

        {evidenceSummary ? (
          <div className="space-y-2 rounded-md border p-3 text-xs">
            <p className="font-semibold">Grounding & Evidence Check</p>
            <p><strong>Facts used:</strong> {evidenceSummary.usedFacts.join("; ") || "None"}</p>
            <p><strong>Research evidence:</strong> {evidenceSummary.usedResearchEvidence.join("; ") || "None"}</p>
            <p><strong>Knowledge cited:</strong> {evidenceSummary.usedKnowledgeTitles.join("; ") || "None"}</p>
            {evidenceSummary.evidenceCaveats.length > 0 ? (
              <p className="text-amber-700 dark:text-amber-400">
                <strong>Caveats:</strong> {evidenceSummary.evidenceCaveats.join("; ")}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <aside className="space-y-4 rounded-lg border bg-card p-4">
        <div>
          <h3 className="text-sm font-semibold">Consent & Compliance Status</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Publicly listed phone/email details do not grant marketing consent. Configure documented basis before sending.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          <Badge variant={activePref?.consent_status === "granted" ? "secondary" : "outline"}>
            Consent: {activePref?.consent_status ?? "unknown"}
          </Badge>
          {activePref?.opted_out ? <Badge variant="destructive">Opted out</Badge> : null}
          {activePref?.suppressed ? <Badge variant="destructive">Suppressed</Badge> : null}
          {activePref?.trai_dnd_checked ? (
            <Badge variant="outline">TRAI DND checked</Badge>
          ) : null}
        </div>

        <form action={prefAction} className="space-y-2.5 border-t pt-3">
          <input type="hidden" name="prospectId" value={prospectId} />
          <input type="hidden" name="contactId" value={contactId} />
          <input type="hidden" name="channel" value={channel} />

          <div className="space-y-1">
            <Label htmlFor="pref-consent" className="text-xs">Consent status</Label>
            <select
              id="pref-consent"
              name="consentStatus"
              defaultValue={activePref?.consent_status ?? "unknown"}
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="unknown">Unknown</option>
              <option value="not_requested">Not requested</option>
              <option value="pending">Pending</option>
              <option value="granted">Granted</option>
              <option value="denied">Denied</option>
              <option value="withdrawn">Withdrawn</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="pref-basis" className="text-xs">Lawful basis</Label>
            <select
              id="pref-basis"
              name="lawfulBasis"
              defaultValue={activePref?.lawful_basis ?? "none"}
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="none">None</option>
              <option value="explicit_consent">Explicit consent</option>
              <option value="contract_necessity">Contract / inquiry</option>
              <option value="legitimate_interest">Legitimate B2B interest</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="pref-src" className="text-xs">Consent source</Label>
            <Input
              id="pref-src"
              name="consentSource"
              defaultValue={activePref?.consent_source ?? ""}
              placeholder="Inbound web form / WhatsApp opt-in"
              className="h-8 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="pref-cc" className="text-xs">Country code</Label>
            <Input
              id="pref-cc"
              name="countryCode"
              defaultValue={activePref?.country_code ?? "IN"}
              className="h-8 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              name="traiDndChecked"
              defaultChecked={Boolean(activePref?.trai_dnd_checked)}
            />
            India TRAI DND / commercial eligibility verified
          </label>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              name="dpdpNoticeProvided"
              defaultChecked={Boolean(activePref?.dpdp_notice_provided)}
            />
            India DPDP privacy notice provided
          </label>

          <label className="flex items-center gap-2 text-xs text-destructive">
            <input
              type="checkbox"
              name="optedOut"
              defaultChecked={Boolean(activePref?.opted_out)}
            />
            Opted out (block all outbound sends)
          </label>

          <label className="flex items-center gap-2 text-xs text-destructive">
            <input
              type="checkbox"
              name="suppressed"
              defaultChecked={Boolean(activePref?.suppressed)}
            />
            Add to suppression list
          </label>

          <Input
            name="suppressionReason"
            defaultValue={activePref?.suppression_reason ?? ""}
            placeholder="Suppression reason (if checked)"
            className="h-8 text-xs"
          />

          {prefState.error ? (
            <p role="alert" className="text-xs text-destructive">
              {prefState.error}
            </p>
          ) : null}
          {prefState.success ? (
            <p role="status" className="text-xs">
              {prefState.success}
            </p>
          ) : null}

          <Button type="submit" size="sm" variant="outline" disabled={savingPref || !prospectId} className="w-full">
            {savingPref ? "Saving..." : "Update consent & compliance"}
          </Button>
        </form>
      </aside>
    </div>
  );
}
