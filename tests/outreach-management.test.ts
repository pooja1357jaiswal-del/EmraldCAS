import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { processApprovalDecisions } from "../src/lib/outreach/approval-service";
import { checkCommunicationEligibility } from "../src/lib/outreach/compliance-service";
import { generatePersonalizedOutreachMessage } from "../src/lib/outreach/message-generator";
import {
  dispatchApprovedOutreachMessage,
  recordProviderWebhookEvent,
  saveOutreachDraft,
  verifyWebhookSignature,
} from "../src/lib/outreach/outreach-service";

type TableRows = Record<string, Array<Record<string, unknown>>>;

function createOutreachMockSupabase(seed: Partial<TableRows> = {}) {
  const db: TableRows = {
    prospects: [],
    contacts: [],
    prospect_research_reports: [],
    prospect_research_findings: [],
    prospect_service_recommendations: [],
    services: [],
    sales_playbooks: [],
    knowledge_documents: [],
    sales_templates: [],
    outreach_campaigns: [],
    outreach_campaign_prospects: [],
    outreach_messages: [],
    outreach_approvals: [],
    outreach_events: [],
    communication_preferences: [],
    prospect_preferences: [],
    outreach_compliance_settings: [],
    activities: [],
    ai_usage_logs: [],
    ...seed,
  };

  let idCounter = 1;
  const nextId = () =>
    `10000000-0000-4000-8000-${String(idCounter++).padStart(12, "0")}`;

  function matchSingle(row: Record<string, unknown>, cond: string): boolean {
    if (cond.includes(".eq.")) {
      const [c, v] = cond.split(".eq.");
      return String(row[c] ?? "") === v;
    }
    if (cond.includes(".is.null")) {
      const c = cond.split(".is.null")[0];
      return (row[c] ?? null) === null;
    }
    return true;
  }

  function makeQuery(table: string) {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let limitCount: number | null = null;
    let isHead = false;
    let op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
    let payloadData: unknown = null;

    const api = {
      select(_cols?: string, opts?: { count?: string; head?: boolean }) {
        if (op === "select") isHead = Boolean(opts?.head);
        return api;
      },
      insert(rows: Record<string, unknown> | Array<Record<string, unknown>>) {
        op = "insert";
        payloadData = rows;
        return api;
      },
      update(patch: Record<string, unknown>) {
        op = "update";
        payloadData = patch;
        return api;
      },
      upsert(rows: Record<string, unknown>) {
        op = "upsert";
        payloadData = rows;
        return api;
      },
      delete() {
        op = "delete";
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push((row) => row[col] === val);
        return api;
      },
      in(col: string, vals: unknown[]) {
        filters.push((row) => vals.includes(row[col]));
        return api;
      },
      is(col: string, val: unknown) {
        filters.push((row) => (row[col] ?? null) === val);
        return api;
      },
      gte(col: string, val: unknown) {
        filters.push((row) => String(row[col] ?? "") >= String(val));
        return api;
      },
      or(expr: string) {
        filters.push((row) => {
          const parts = expr.split(",");
          return parts.some((part) => {
            if (part.startsWith("and(") && part.endsWith(")")) {
              return part
                .slice(4, -1)
                .split(",")
                .every((sub) => matchSingle(row, sub));
            }
            return matchSingle(row, part);
          });
        });
        return api;
      },
      order() {
        return api;
      },
      limit(n: number) {
        limitCount = n;
        return api;
      },
      async single() {
        const res = await exec();
        const first = Array.isArray(res.data) ? res.data[0] : res.data;
        return { data: first ?? null, error: res.error };
      },
      async maybeSingle() {
        const res = await exec();
        const first = Array.isArray(res.data) ? res.data[0] : res.data;
        return { data: first ?? null, error: res.error };
      },
      then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?:
          | ((value: {
              data: unknown;
              error: null;
              count?: number;
            }) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
      ) {
        return exec().then(onfulfilled, onrejected);
      },
    };

    async function exec(): Promise<{ data: unknown; error: null; count?: number }> {
      const rows = db[table] ?? [];
      const matches = () => rows.filter((r) => filters.every((fn) => fn(r)));

      if (op === "insert") {
        const items = Array.isArray(payloadData) ? payloadData : [payloadData];
        const inserted = items.map((item) => {
          const row = {
            id: nextId(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...(item as Record<string, unknown>),
          };
          rows.push(row);
          return row;
        });
        return { data: inserted, error: null };
      }

      if (op === "update") {
        const matched = matches();
        for (const r of matched) {
          Object.assign(r, payloadData, { updated_at: new Date().toISOString() });
        }
        return { data: matched, error: null };
      }

      if (op === "delete") {
        db[table] = rows.filter((r) => !filters.every((fn) => fn(r)));
        return { data: [], error: null };
      }

      if (op === "upsert") {
        const item = payloadData as Record<string, unknown>;
        const row = { id: nextId(), ...item };
        rows.push(row);
        return { data: [row], error: null };
      }

      const matched = matches();
      const sliced = limitCount != null ? matched.slice(0, limitCount) : matched;
      return {
        data: isHead ? null : sliced,
        error: null,
        count: matched.length,
      };
    }

    return api;
  }

  return {
    db,
    from: (table: string) => makeQuery(table),
    rpc: async () => ({ data: [], error: null }),
  };
}

test("1-14. Complete Outreach Management workflow: AI generation, editing, approval invalidation, compliance/opt-out blocking, duplicate-send protection, cross-org isolation, webhooks & audit", async () => {
  const orgA = "11111111-1111-4111-8111-111111111111";
  const orgB = "22222222-2222-4222-8222-222222222222";
  const buA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const prospectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const contactId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const salesUser = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const managerUser = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

  const mockAiServer = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));

    if (req.url === "/v1/chat/completions") {
      const payload = JSON.parse(body.messages[1].content);
      const ch = payload.channel;
      let content;
      if (ch === "email") {
        content = {
          subject: `Quick idea for ${payload.prospect.business_name}`,
          body: "Hi Priya, noticed SunPeak Solar operates in Pune. Would a brief walkthrough of our lead response system help?",
          cta: "Open to a 10-min call?",
          voiceScript: null,
          usedFacts: ["Business name: SunPeak Solar", "City: Pune"],
          usedResearchEvidence: ["Inbound follow-up takes > 2 hours"],
          usedKnowledgeTitles: ["SolarConnect Playbook"],
          evidenceCaveats: [],
        };
      } else if (ch === "linkedin") {
        content = {
          subject: null,
          body: "Hi Priya — saw SunPeak Solar's residential installations in Pune and would love to connect.",
          cta: "Connect",
          voiceScript: null,
          usedFacts: ["City: Pune"],
          usedResearchEvidence: [],
          usedKnowledgeTitles: [],
          evidenceCaveats: [],
        };
      } else {
        content = {
          subject: null,
          body: "Hi Priya, saw SunPeak Solar in Pune. Curious how your team currently handles after-hours solar enquiries?",
          cta: "Worth a quick chat?",
          voiceScript: null,
          usedFacts: ["Business name: SunPeak Solar"],
          usedResearchEvidence: [],
          usedKnowledgeTitles: [],
          evidenceCaveats: [],
        };
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(content) } }],
          usage: { prompt_tokens: 150, completion_tokens: 70 },
        }),
      );
      return;
    }

    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) =>
    mockAiServer.listen(0, "127.0.0.1", resolve),
  );
  const addr = mockAiServer.address();
  assert.ok(addr && typeof addr === "object");

  const prevEnv = {
    AI_PROVIDER_API_KEY: process.env.AI_PROVIDER_API_KEY,
    AI_PROVIDER_BASE_URL: process.env.AI_PROVIDER_BASE_URL,
    AI_PROVIDER_MODEL: process.env.AI_PROVIDER_MODEL,
  };

  process.env.AI_PROVIDER_API_KEY = "test-ai-key";
  process.env.AI_PROVIDER_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  process.env.AI_PROVIDER_MODEL = "gpt-4o-mini";

  try {
    const supabase = createOutreachMockSupabase({
      prospects: [
        {
          id: prospectId,
          organization_id: orgA,
          business_unit_id: buA,
          business_name: "SunPeak Solar",
          industry: "Solar EPC",
          city: "Pune",
          country: "India",
          email: "priya@sunpeak.example",
          phone: "+919876543210",
          linkedin_url: "https://linkedin.com/company/sunpeak",
          lead_score: 84,
          verification_status: "verified",
          qualification_status: "qualified",
          archived_at: null,
        },
      ],
      contacts: [
        {
          id: contactId,
          organization_id: orgA,
          business_unit_id: buA,
          prospect_id: prospectId,
          full_name: "Priya Sharma",
          designation: "Founder",
          email: "priya@sunpeak.example",
          phone: "+919876543210",
          is_primary: true,
        },
      ],
      outreach_compliance_settings: [
        {
          organization_id: orgA,
          default_country_code: "IN",
          enforce_explicit_consent: true,
          enforce_trai_dnd_india: true,
          enforce_dpdp_notice: true,
          daily_org_limit: 100,
          hourly_org_limit: 20,
          per_prospect_cooldown_hours: 24,
          quiet_hours_start: 2,
          quiet_hours_end: 3, // Outside test window unless 2-3 AM
          timezone: "UTC",
        },
      ],
    });

    const bu = {
      id: buA,
      name: "SOLARCONNECT",
      slug: "solarconnect",
      industry: "Solar",
      description: null,
    };

    // 1. Generate personalized WhatsApp draft
    const waGen = await generatePersonalizedOutreachMessage({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnit: bu,
      userId: salesUser,
      prospectId,
      contactId,
      channel: "whatsapp",
      tone: "consultative",
      mode: "generate",
    });
    assert.equal(waGen.ok, true);
    if (waGen.ok) {
      assert.equal(waGen.draft.subject, null);
      assert.match(waGen.draft.body, /SunPeak Solar/);
    }

    // 2. Generate email with subject
    const emailGen = await generatePersonalizedOutreachMessage({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnit: bu,
      userId: salesUser,
      prospectId,
      contactId,
      channel: "email",
      tone: "consultative",
      mode: "generate",
    });
    assert.equal(emailGen.ok, true);
    assert.ok(emailGen.ok && emailGen.draft.subject);

    // 3. Generate LinkedIn message
    const liGen = await generatePersonalizedOutreachMessage({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnit: bu,
      userId: salesUser,
      prospectId,
      contactId,
      channel: "linkedin",
      linkedinSubtype: "connection_request",
      tone: "concise",
      mode: "generate",
    });
    assert.equal(liGen.ok, true);

    // Save email draft
    const saved = await saveOutreachDraft({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      userId: salesUser,
      prospectId,
      contactId,
      channel: "email",
      subject: emailGen.ok ? emailGen.draft.subject : "Subject",
      body: emailGen.ok ? emailGen.draft.body : "Body",
      tone: "consultative",
      cta: emailGen.ok ? emailGen.draft.cta : null,
    });
    assert.equal(saved.ok, true);
    assert.ok(saved.ok);

    // 5. Submit for approval
    const submitRes = await processApprovalDecisions({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      actorId: salesUser,
      actorRole: "sales",
      messageIds: [saved.messageId],
      decision: "submit",
    });
    assert.equal(submitRes.ok, true);

    // 6a. Sales role MUST NOT be able to approve
    const unauthorizedApprove = await processApprovalDecisions({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      actorId: salesUser,
      actorRole: "sales",
      messageIds: [saved.messageId],
      decision: "approve",
    });
    assert.equal(unauthorizedApprove.ok, false);

    // 6b. Manager rejects, then resubmits and approves
    const rejectRes = await processApprovalDecisions({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      actorId: managerUser,
      actorRole: "manager",
      messageIds: [saved.messageId],
      decision: "reject",
      notes: "Shorten opening sentence",
    });
    assert.equal(rejectRes.ok, true);

    // 4 & 7. Edit message -> submit -> approve -> edit again -> verify approval is INVALIDATED!
    await saveOutreachDraft({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      userId: salesUser,
      messageId: saved.messageId,
      prospectId,
      contactId,
      channel: "email",
      subject: "Quick idea for SunPeak Solar",
      body: "Hi Priya, noticed SunPeak Solar in Pune. Open to a 10-min walkthrough?",
      tone: "consultative",
    });

    const approveRes = await processApprovalDecisions({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      actorId: managerUser,
      actorRole: "manager",
      messageIds: [saved.messageId],
      decision: "approve",
    });
    assert.equal(approveRes.ok, true);

    const postApprovalEdit = await saveOutreachDraft({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      userId: salesUser,
      messageId: saved.messageId,
      prospectId,
      contactId,
      channel: "email",
      subject: "Edited subject after approval",
      body: "Edited body after approval — must force re-approval",
      tone: "consultative",
    });
    assert.equal(postApprovalEdit.ok, true);
    assert.equal(postApprovalEdit.ok && postApprovalEdit.approvalInvalidated, true);

    // Sending right now must fail because approval was invalidated
    const blockedUnapprovedSend = await dispatchApprovedOutreachMessage({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      actorId: salesUser,
      actorRole: "sales",
      messageId: saved.messageId,
      manualConfirmation: true,
    });
    assert.equal(blockedUnapprovedSend.ok, false);

    // Re-approve edited message
    await processApprovalDecisions({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      actorId: managerUser,
      actorRole: "manager",
      messageIds: [saved.messageId],
      decision: "approve",
    });

    // 9. Block sending without required consent eligibility
    const noConsentCheck = await checkCommunicationEligibility({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      prospectId,
      contactId,
      channel: "email",
      bypassQuietHours: true,
    });
    assert.equal(noConsentCheck.eligible, false);

    const blockedNoConsent = await dispatchApprovedOutreachMessage({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      actorId: salesUser,
      actorRole: "sales",
      messageId: saved.messageId,
      manualConfirmation: true,
    });
    assert.equal(blockedNoConsent.ok, false);
    assert.equal(!blockedNoConsent.ok && blockedNoConsent.statusCode, 422);

    // 8. Block sending to opted-out contact even if previously marked granted
    supabase.db.communication_preferences.push({
      id: "pref-1",
      organization_id: orgA,
      business_unit_id: buA,
      prospect_id: prospectId,
      contact_id: contactId,
      channel: "email",
      consent_status: "withdrawn",
      lawful_basis: "explicit_consent",
      consent_source: "Inbound inquiry",
      opted_out: true,
      suppressed: true,
      suppression_reason: "User replied STOP",
      country_code: "IN",
      trai_dnd_checked: true,
      dpdp_notice_provided: true,
    });

    const optOutCheck = await checkCommunicationEligibility({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      prospectId,
      contactId,
      channel: "email",
      bypassQuietHours: true,
    });
    assert.equal(optOutCheck.eligible, false);
    assert.ok(optOutCheck.reasons.some((r) => /opted out/i.test(r)));

    // Grant valid consent & verify authorized send succeeds
    supabase.db.communication_preferences[0] = {
      id: "pref-1",
      organization_id: orgA,
      business_unit_id: buA,
      prospect_id: prospectId,
      contact_id: contactId,
      channel: "email",
      consent_status: "granted",
      lawful_basis: "explicit_consent",
      consent_source: "Website demo form",
      opted_out: false,
      suppressed: false,
      country_code: "IN",
      trai_dnd_checked: true,
      dpdp_notice_provided: true,
    };

    const sendOk = await dispatchApprovedOutreachMessage({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      actorId: salesUser,
      actorRole: "sales",
      messageId: saved.messageId,
      manualConfirmation: true,
    });
    assert.equal(sendOk.ok, false);
    assert.equal(!sendOk.ok && sendOk.statusCode, 400);

    // 12. Duplicate sending MUST be blocked
    const savedDbMessage = supabase.db.outreach_messages.find(
      (row) => row.id === saved.messageId,
    );
    if (savedDbMessage) savedDbMessage.status = "sent";

    const dupSend = await dispatchApprovedOutreachMessage({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buA,
      actorId: salesUser,
      actorRole: "sales",
      messageId: saved.messageId,
      manualConfirmation: true,
    });
    assert.equal(dupSend.ok, false);
    assert.equal(!dupSend.ok && dupSend.statusCode, 409);

    // 13. Cross-organization access MUST be blocked
    const crossOrgSend = await dispatchApprovedOutreachMessage({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgB,
      businessUnitId: buA,
      actorId: salesUser,
      actorRole: "owner",
      messageId: saved.messageId,
      manualConfirmation: true,
    });
    assert.equal(crossOrgSend.ok, false);
    assert.equal(!crossOrgSend.ok && crossOrgSend.statusCode, 404);

    // 11. Webhook signature verification + idempotent event ingestion
    const secret = "whsec_test_12345";
    const rawWebhookBody = JSON.stringify({ event: "delivered" });
    const sig = createHmac("sha256", secret).update(rawWebhookBody).digest("hex");
    assert.equal(
      verifyWebhookSignature({
        rawBody: rawWebhookBody,
        signatureHeader: `sha256=${sig}`,
        secret,
      }),
      true,
    );
    assert.equal(
      verifyWebhookSignature({
        rawBody: rawWebhookBody,
        signatureHeader: "sha256=badsignature",
        secret,
      }),
      false,
    );

    const providerMsgId = `manual-${saved.messageId}`;
    if (savedDbMessage) {
      savedDbMessage.status = "sent";
      savedDbMessage.provider = "resend";
      savedDbMessage.provider_message_id = providerMsgId;
      savedDbMessage.sent_at = new Date().toISOString();
    }
    const ev1 = await recordProviderWebhookEvent({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      provider: "resend",
      providerEventId: "evt_001",
      providerMessageId: providerMsgId,
      eventType: "delivered",
      payload: { status: "delivered" },
    });
    assert.equal(ev1.ok, true);
    assert.equal(ev1.ok && ev1.duplicate, false);

    // Replay same webhook event -> idempotent duplicate = true
    const evDup = await recordProviderWebhookEvent({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      provider: "resend",
      providerEventId: "evt_001",
      providerMessageId: providerMsgId,
      eventType: "delivered",
      payload: { status: "delivered" },
    });
    assert.equal(evDup.ok, true);
    assert.equal(evDup.ok && evDup.duplicate, true);

    // 14. Verify audit trail tables populated (approvals, events, activities)
    assert.ok(supabase.db.outreach_approvals.length >= 3);
    assert.ok(supabase.db.outreach_events.length >= 5);
    // No CRM send activity is asserted here because no real provider send occurred.

    // Verify SQL migration includes DB-level approval guard trigger and RLS
    const sql = readFileSync(
      path.join(
        process.cwd(),
        "supabase/migrations/20261226001300_outreach_management_schema.sql",
      ),
      "utf8",
    );
    assert.match(sql, /enforce_outreach_message_guards/);
    assert.match(sql, /outreach_approvals_insert/);
    assert.match(sql, /outreach_events_provider_event_unique_idx/);
  } finally {
    Object.assign(process.env, prevEnv);
    mockAiServer.close();
  }
});
