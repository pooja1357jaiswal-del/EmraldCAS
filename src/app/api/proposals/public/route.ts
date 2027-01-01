import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { publicProposalAcceptanceSchema } from "@/lib/deals/schemas";
import { hashProposalShareToken } from "@/lib/deals/share-token";
import { createFollowUpNotification } from "@/lib/follow-ups/notifications-service";

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token")?.trim();
  if (!token || token.length < 16) {
    return NextResponse.json({ error: "Invalid proposal link." }, { status: 400 });
  }

  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Public proposal sharing is not configured (missing SUPABASE_SERVICE_ROLE_KEY)." },
      { status: 503 },
    );
  }

  const tokenHash = hashProposalShareToken(token);
  const { data: link } = await supabase
    .from("proposal_share_links")
    .select("id, organization_id, proposal_id, version_id, expires_at, revoked_at, view_count")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!link) {
    return NextResponse.json({ error: "Proposal link not found." }, { status: 404 });
  }
  if (link.revoked_at) {
    return NextResponse.json({ error: "This proposal link has been revoked." }, { status: 410 });
  }
  if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "This proposal link has expired." }, { status: 410 });
  }

  const [proposalRes, versionRes] = await Promise.all([
    supabase
      .from("proposals")
      .select("id, title, currency, status, valid_until, payment_terms, terms_and_conditions, accepted_at, rejected_at")
      .eq("id", link.proposal_id)
      .maybeSingle(),
    supabase
      .from("proposal_versions")
      .select("id, version_number, content_snapshot, items_snapshot, totals_snapshot, created_at")
      .eq("id", link.version_id)
      .maybeSingle(),
  ]);

  if (!proposalRes.data || !versionRes.data) {
    return NextResponse.json({ error: "Proposal version unavailable." }, { status: 404 });
  }

  // Record view WITHOUT marking accepted
  const nowIso = new Date().toISOString();
  await supabase
    .from("proposal_share_links")
    .update({ view_count: (link.view_count ?? 0) + 1, last_viewed_at: nowIso })
    .eq("id", link.id);

  if (proposalRes.data.status === "shared") {
    await supabase
      .from("proposals")
      .update({ status: "viewed" })
      .eq("id", link.proposal_id);
  }

  await supabase.from("proposal_events").insert({
    organization_id: link.organization_id,
    proposal_id: link.proposal_id,
    event_type: "viewed",
    metadata: { version_id: link.version_id, version_number: versionRes.data.version_number },
  });

  // Never expose internal notes, deal commentary, or unrelated CRM data
  return NextResponse.json({
    proposal: {
      title: proposalRes.data.title,
      currency: proposalRes.data.currency,
      status: proposalRes.data.status === "shared" ? "viewed" : proposalRes.data.status,
      validUntil: proposalRes.data.valid_until,
      paymentTerms: proposalRes.data.payment_terms,
      termsAndConditions: proposalRes.data.terms_and_conditions,
      acceptedAt: proposalRes.data.accepted_at,
      rejectedAt: proposalRes.data.rejected_at,
    },
    version: {
      versionNumber: versionRes.data.version_number,
      content: versionRes.data.content_snapshot,
      items: versionRes.data.items_snapshot,
      totals: versionRes.data.totals_snapshot,
      createdAt: versionRes.data.created_at,
    },
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = publicProposalAcceptanceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid submission." },
      { status: 400 },
    );
  }

  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Public proposal acceptance is not configured (missing SUPABASE_SERVICE_ROLE_KEY)." },
      { status: 503 },
    );
  }

  const tokenHash = hashProposalShareToken(parsed.data.token);
  const { data: link } = await supabase
    .from("proposal_share_links")
    .select("id, organization_id, proposal_id, version_id, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!link) return NextResponse.json({ error: "Proposal link not found." }, { status: 404 });
  if (link.revoked_at) return NextResponse.json({ error: "Proposal link has been revoked." }, { status: 410 });
  if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "Proposal link has expired." }, { status: 410 });
  }

  const { data: proposal } = await supabase
    .from("proposals")
    .select("id, organization_id, business_unit_id, deal_id, title, status")
    .eq("id", link.proposal_id)
    .maybeSingle();

  if (!proposal) return NextResponse.json({ error: "Proposal not found." }, { status: 404 });
  if (["accepted", "rejected", "withdrawn", "expired"].includes(proposal.status)) {
    return NextResponse.json(
      { error: `Proposal is already ${proposal.status} and cannot be updated.` },
      { status: 409 },
    );
  }

  const nowIso = new Date().toISOString();
  if (parsed.data.action === "accept") {
    await supabase
      .from("proposals")
      .update({
        status: "accepted",
        accepted_at: nowIso,
        accepted_by_name: parsed.data.name,
        accepted_by_email: parsed.data.email,
      })
      .eq("id", proposal.id);

    // Preserve exact accepted version reference on the deal
    await supabase
      .from("deals")
      .update({
        accepted_proposal_id: proposal.id,
        accepted_proposal_version_id: link.version_id,
      })
      .eq("id", proposal.deal_id)
      .eq("organization_id", proposal.organization_id);

    await supabase.from("proposal_events").insert({
      organization_id: proposal.organization_id,
      proposal_id: proposal.id,
      event_type: "accepted",
      metadata: {
        version_id: link.version_id,
        accepted_by_name: parsed.data.name,
        accepted_by_email: parsed.data.email,
        method: "manual_web_acceptance",
      },
    });

    await createFollowUpNotification(supabase, {
      organizationId: proposal.organization_id,
      businessUnitId: proposal.business_unit_id,
      notificationType: "proposal_accepted",
      severity: "info",
      title: `Proposal accepted: ${proposal.title}`,
      body: `Accepted by ${parsed.data.name} (${parsed.data.email}).`,
      dedupeKey: `prop_accept:${proposal.id}:${link.version_id}`,
    });

    return NextResponse.json({
      ok: true,
      status: "accepted",
      message: "Thank you. Your manual acceptance of this proposal version has been recorded.",
    });
  }

  await supabase
    .from("proposals")
    .update({
      status: "rejected",
      rejected_at: nowIso,
      rejection_reason: parsed.data.rejectionReason || null,
    })
    .eq("id", proposal.id);

  await supabase.from("proposal_events").insert({
    organization_id: proposal.organization_id,
    proposal_id: proposal.id,
    event_type: "rejected",
    metadata: {
      version_id: link.version_id,
      rejected_by_name: parsed.data.name,
      rejected_by_email: parsed.data.email,
      reason: parsed.data.rejectionReason || null,
    },
  });

  await createFollowUpNotification(supabase, {
    organizationId: proposal.organization_id,
    businessUnitId: proposal.business_unit_id,
    notificationType: "proposal_rejected",
    severity: "warning",
    title: `Proposal rejected: ${proposal.title}`,
    body: parsed.data.rejectionReason || `Rejected by ${parsed.data.name}.`,
    dedupeKey: `prop_reject:${proposal.id}:${link.version_id}`,
  });

  return NextResponse.json({
    ok: true,
    status: "rejected",
    message: "Your response has been recorded and shared with the team.",
  });
}
