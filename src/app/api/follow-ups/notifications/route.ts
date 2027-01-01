import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ notifications: [], unreadCount: 0 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("follow_up_notifications")
    .select(
      "id, notification_type, title, body, severity, is_read, prospect_id, task_id, created_at",
    )
    .eq("organization_id", authorized.membership.organization_id)
    .or(
      `recipient_user_id.is.null,recipient_user_id.eq.${authorized.user.id}`,
    )
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    return NextResponse.json({ notifications: [], unreadCount: 0 });
  }

  const notifications = data ?? [];
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  return NextResponse.json({ notifications, unreadCount });
}

export async function PATCH(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  const supabase = await createSupabaseServerClient();

  if (body?.id) {
    await supabase
      .from("follow_up_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", body.id)
      .eq("organization_id", authorized.membership.organization_id);
  } else {
    await supabase
      .from("follow_up_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("organization_id", authorized.membership.organization_id)
      .eq("is_read", false);
  }

  return NextResponse.json({ ok: true });
}
