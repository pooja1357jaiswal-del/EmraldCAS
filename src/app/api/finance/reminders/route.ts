import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { createFollowUpNotification } from "@/lib/follow-ups/notifications-service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");
  const isCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  let supabase;
  let orgFilter: string | null = null;

  if (isCron) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !key) {
      return NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY required for cron execution." },
        { status: 503 },
      );
    }
    supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  } else {
    try {
      const authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
      orgFilter = authorized.membership.organization_id;
    } catch {
      return NextResponse.json({ error: "Permission required." }, { status: 403 });
    }
    supabase = await createSupabaseServerClient();
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  let query = supabase
    .from("payment_reminders")
    .select("id, organization_id, business_unit_id, invoice_id, offset_days, scheduled_for")
    .eq("status", "pending")
    .lte("scheduled_for", todayIso)
    .limit(50);

  if (orgFilter) query = query.eq("organization_id", orgFilter);

  const { data: due } = await query;
  let processed = 0;

  for (const r of due ?? []) {
    const { data: inv } = await supabase
      .from("invoices")
      .select("invoice_number, status, outstanding_balance, currency")
      .eq("id", r.invoice_id)
      .maybeSingle();

    if (!inv || ["paid", "cancelled", "void"].includes(inv.status)) {
      await supabase.from("payment_reminders").update({ status: "stopped" }).eq("id", r.id);
      continue;
    }

    await supabase
      .from("payment_reminders")
      .update({ status: "sent", sent_at: new Date().toISOString() })
      .eq("id", r.id);

    await createFollowUpNotification(supabase, {
      organizationId: r.organization_id,
      businessUnitId: r.business_unit_id,
      notificationType: r.offset_days > 0 ? "invoice_overdue" : "due_today",
      severity: r.offset_days > 0 ? "warning" : "info",
      title: `Payment reminder: ${inv.invoice_number}`,
      body: `Outstanding ${inv.currency} ${inv.outstanding_balance} (${r.offset_days >= 0 ? `${r.offset_days}d overdue/due` : `${Math.abs(r.offset_days)}d before due`}).`,
      dedupeKey: `pay_rem_notif:${r.id}`,
    });

    processed += 1;
  }

  return NextResponse.json({ ok: true, processed });
}
