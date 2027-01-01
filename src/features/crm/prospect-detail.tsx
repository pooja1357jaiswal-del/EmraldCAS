"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  addActivityAction,
  addContactAction,
  archiveProspectAction,
  assignProspectAction,
  updateFollowUpAction,
  type CrmActionState,
} from "@/app/(dashboard)/crm-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Prospect = {
  id: string;
  business_name: string;
  website: string | null;
  industry: string | null;
  business_type: string | null;
  description: string | null;
  location: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  qualification_status: string;
  lead_score: number;
  assigned_to: string | null;
  notes: string | null;
  next_follow_up_at: string | null;
  last_contacted_at: string | null;
  source: string | null;
  verification_status: string;
};

export function ProspectDetail({
  prospect,
  contacts,
  activities,
  members,
  latestResearch,
  canManage,
}: {
  prospect: Prospect;
  contacts: Array<{
    id: string;
    full_name: string;
    designation: string | null;
    email: string | null;
    phone: string | null;
    linkedin_url: string | null;
    is_primary: boolean;
  }>;
  activities: Array<{
    id: string;
    activity_type: string;
    title: string;
    description: string | null;
    outcome: string | null;
    occurred_at: string;
    performed_by: string | null;
  }>;
  members: Array<{ user_id: string; role: string }>;
  latestResearch?: {
    id: string;
    executive_summary: string | null;
    sales_angle: string | null;
    research_confidence: string;
    research_timestamp: string;
  } | null;
  canManage: boolean;
}) {
  const [tab, setTab] = useState("Overview");
  const [contactState, contactAction, contactPending] =
    useActionState<CrmActionState, FormData>(
      addContactAction.bind(null, prospect.id),
      {},
    );
  const [activityState, activityAction, activityPending] =
    useActionState<CrmActionState, FormData>(
      addActivityAction.bind(null, prospect.id),
      {},
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{prospect.business_name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {[prospect.industry, prospect.city, prospect.country].filter(Boolean).join(" • ") || "No business context"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{prospect.qualification_status}</Badge>
          <Button asChild variant="outline" size="sm">
            <Link href={`/knowledge?section=assistant&prospectId=${prospect.id}`}>
              Prepare with AI Assistant
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/outreach?section=composer&prospectId=${prospect.id}`}>
              Compose Outreach
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/follow-ups?section=composer&prospectId=${prospect.id}`}>
              Schedule Follow-up
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/conversations?prospectId=${prospect.id}`}>
              Conversations
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/meetings?prospectId=${prospect.id}`}>
              Schedule Meeting
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/deals?prospectId=${prospect.id}`}>
              Create Deal
            </Link>
          </Button>
          {canManage ? (
            <form action={async () => { await archiveProspectAction(prospect.id); }}>
              <Button type="submit" variant="outline">Archive</Button>
            </form>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b">
        {["Overview", "Contacts", "Activities", "Research", "Deals", "Notes"].map((name) => (
          <button
            key={name}
            type="button"
            className={`border-b-2 px-3 py-2 text-sm ${tab === name ? "border-foreground" : "border-transparent text-muted-foreground"}`}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>

      {tab === "Overview" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-lg border bg-card p-5">
            <h2 className="font-medium">Business information</h2>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <Info label="Website" value={prospect.website} />
              <Info label="Industry" value={prospect.industry} />
              <Info label="Business type" value={prospect.business_type} />
              <Info label="Phone" value={prospect.phone} />
              <Info label="Email" value={prospect.email} />
              <Info label="Location" value={[prospect.location, prospect.city, prospect.state, prospect.country].filter(Boolean).join(", ")} />
              <Info label="Lead score" value={String(prospect.lead_score)} />
              <Info label="Verification" value={prospect.verification_status} />
              <Info label="Source" value={prospect.source} />
              <Info label="Next follow-up" value={prospect.next_follow_up_at ? new Date(prospect.next_follow_up_at).toLocaleString() : null} />
            </dl>
          </section>
          <section className="space-y-4 rounded-lg border bg-card p-5">
            <h2 className="font-medium">Assignment</h2>
            {canManage ? (
              <form action={async (formData) => {
                await assignProspectAction(prospect.id, String(formData.get("assignee") ?? ""));
              }} className="space-y-3">
                <Select name="assignee" defaultValue={prospect.assigned_to ?? ""}>
                  <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                  <SelectContent>
                    {members.map((member) => (
                      <SelectItem key={member.user_id} value={member.user_id}>
                        {member.user_id} • {member.role}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button type="submit" variant="outline">Update assignment</Button>
              </form>
            ) : null}

            <FollowUpForm prospectId={prospect.id} current={prospect.next_follow_up_at} />
          </section>
        </div>
      ) : null}

      {tab === "Contacts" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <section className="space-y-3">
            {contacts.length === 0 ? (
              <Empty text="No contacts have been added." />
            ) : (
              contacts.map((contact) => (
                <article key={contact.id} className="rounded-lg border bg-card p-4">
                  <div className="flex justify-between gap-3">
                    <h3 className="font-medium">{contact.full_name}</h3>
                    {contact.is_primary ? <Badge variant="secondary">Primary</Badge> : null}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{contact.designation ?? "No designation"}</p>
                  <p className="mt-2 text-sm">{contact.email ?? contact.phone ?? "No contact details"}</p>
                </article>
              ))
            )}
          </section>
          {canManage ? (
            <form action={contactAction} className="space-y-3 rounded-lg border bg-card p-4">
              <h2 className="font-medium">Add contact</h2>
              <Field label="Full name" name="full_name" required />
              <Field label="Designation" name="designation" />
              <Field label="Email" name="email" type="email" />
              <Field label="Phone" name="phone" />
              <Field label="LinkedIn" name="linkedin_url" type="url" />
              <div className="space-y-2">
                <Label>Primary contact</Label>
                <Select name="is_primary" defaultValue="false">
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="false">No</SelectItem>
                    <SelectItem value="true">Yes</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {contactState.error ? <p role="alert" className="text-sm text-destructive">{contactState.error}</p> : null}
              {contactState.success ? <p role="status" className="text-sm">{contactState.success}</p> : null}
              <Button type="submit" disabled={contactPending}>Add contact</Button>
            </form>
          ) : null}
        </div>
      ) : null}

      {tab === "Activities" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <section className="space-y-3">
            {activities.length === 0 ? <Empty text="No activities have been recorded." /> : activities.map((activity) => (
              <article key={activity.id} className="rounded-lg border bg-card p-4">
                <div className="flex justify-between gap-3">
                  <h3 className="font-medium">{activity.title}</h3>
                  <time className="text-xs text-muted-foreground">{new Date(activity.occurred_at).toLocaleString()}</time>
                </div>
                {activity.description ? <p className="mt-2 text-sm text-muted-foreground">{activity.description}</p> : null}
              </article>
            ))}
          </section>
          {canManage ? (
            <form action={activityAction} className="space-y-3 rounded-lg border bg-card p-4">
              <h2 className="font-medium">Add activity</h2>
              <div className="space-y-2">
                <Label>Activity type</Label>
                <Select name="activity_type" defaultValue="note">
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="note">Note</SelectItem>
                    <SelectItem value="call">Call</SelectItem>
                    <SelectItem value="email">Email</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="instagram_message">Instagram message</SelectItem>
                    <SelectItem value="follow_up">Follow-up</SelectItem>
                    <SelectItem value="meeting">Meeting</SelectItem>
                    <SelectItem value="research_completed">Research completed</SelectItem>
                    <SelectItem value="stage_changed">Status changed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Field label="Title" name="title" required />
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea id="description" name="description" />
              </div>
              <Field label="Outcome" name="outcome" />
              {activityState.error ? <p role="alert" className="text-sm text-destructive">{activityState.error}</p> : null}
              {activityState.success ? <p role="status" className="text-sm">{activityState.success}</p> : null}
              <Button type="submit" disabled={activityPending}>Record activity</Button>
            </form>
          ) : null}
        </div>
      ) : null}

      {tab === "Research" ? (
        latestResearch ? (
          <section className="space-y-3 rounded-lg border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-medium">Latest AI Research Report</h2>
              <Badge variant="outline">
                Confidence: {latestResearch.research_confidence}
              </Badge>
            </div>
            {latestResearch.executive_summary ? (
              <p className="text-sm">{latestResearch.executive_summary}</p>
            ) : null}
            {latestResearch.sales_angle ? (
              <p className="text-sm text-muted-foreground">
                <strong>Sales angle:</strong> {latestResearch.sales_angle}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2 pt-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/research">Open Research Intelligence</Link>
              </Button>
              <Button asChild size="sm">
                <Link href={`/knowledge?section=assistant&prospectId=${prospect.id}`}>
                  Ask AI Sales Assistant
                </Link>
              </Button>
            </div>
          </section>
        ) : (
          <Empty text="No research report has been generated for this prospect yet. Run research from Research Intelligence." />
        )
      ) : null}

      {["Deals", "Notes"].includes(tab) ? (
        <Empty text={`${tab} functionality is ready for later CRM modules. No sample data is shown.`} />
      ) : null}
    </div>
  );
}

function FollowUpForm({ prospectId, current }: { prospectId: string; current: string | null }) {
  async function submit(formData: FormData) {
    await updateFollowUpAction(
      prospectId,
      String(formData.get("next_follow_up_at") ?? ""),
      formData.get("complete") === "true",
    );
  }

  return (
    <form action={submit} className="space-y-3">
      <Field label="Next follow-up" name="next_follow_up_at" type="datetime-local" defaultValue={current ? current.slice(0, 16) : ""} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="complete" value="true" />
        Mark current follow-up completed
      </label>
      <Button type="submit" variant="outline">Update follow-up</Button>
    </form>
  );
}

function Info({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words">{value || "-"}</dd>
    </div>
  );
}

function Field({
  label,
  name,
  type = "text",
  required,
  defaultValue,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type={type} required={required} defaultValue={defaultValue} />
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex min-h-56 items-center justify-center rounded-lg border text-sm text-muted-foreground">
      {text}
    </div>
  );
}
