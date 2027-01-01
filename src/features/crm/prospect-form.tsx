"use client";

import { useActionState } from "react";
import { createProspectAction, type CrmActionState } from "@/app/(dashboard)/crm-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function ProspectForm({
  title,
  organizationId,
  businessUnitId,
}: {
  title: string;
  organizationId: string;
  businessUnitId: string;
}) {
  const [state, formAction, pending] =
    useActionState<CrmActionState, FormData>(createProspectAction, {});

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Create a prospect in the selected business unit.
        </p>
      </div>
      <form action={formAction} className="space-y-6 rounded-lg border bg-card p-5">
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="business_unit_id" value={businessUnitId} />

        <Section title="Business information">
          <Field label="Business name" name="business_name" required />
          <Field label="Website" name="website" type="url" />
          <Field label="Industry" name="industry" />
          <Field label="Business type" name="business_type" />
          <Field label="Location" name="location" />
          <Field label="City" name="city" />
          <Field label="State" name="state" />
          <Field label="Country" name="country" />
          <Field label="Postal code" name="postal_code" />
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="description">Business description</Label>
            <Textarea id="description" name="description" />
          </div>
        </Section>

        <Section title="Contact information">
          <Field label="Contact person" name="contact_name" />
          <Field label="Designation" name="designation" />
          <Field label="Contact phone" name="contact_phone" />
          <Field label="Contact email" name="contact_email" type="email" />
          <Field label="Contact LinkedIn" name="contact_linkedin_url" type="url" />
        </Section>

        <Section title="Online presence">
          <Field label="Google Maps URL" name="google_maps_url" type="url" />
          <Field label="LinkedIn" name="linkedin_url" type="url" />
          <Field label="Instagram" name="instagram_url" type="url" />
          <Field label="Facebook" name="facebook_url" type="url" />
        </Section>

        <Section title="CRM information">
          <Field label="Business phone" name="phone" />
          <Field label="Business email" name="email" type="email" />
          <Field label="Source" name="source" />
          <Field label="Source URL" name="source_url" type="url" />
          <Field label="External source ID" name="source_external_id" />
          <Field label="Lead score" name="lead_score" type="number" />
          <Field label="Next follow-up" name="next_follow_up_at" type="datetime-local" />
          <div className="space-y-2">
            <Label>Qualification status</Label>
            <Select name="qualification_status" defaultValue="new">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="researching">Research pending</SelectItem>
                <SelectItem value="researched">Research completed</SelectItem>
                <SelectItem value="qualified">Qualified</SelectItem>
                <SelectItem value="disqualified">Disqualified</SelectItem>
                <SelectItem value="nurture">Nurture</SelectItem>
                <SelectItem value="contacted">Contacted</SelectItem>
                <SelectItem value="converted">Converted</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Verification status</Label>
            <Select name="verification_status" defaultValue="unverified">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="unverified">Unverified</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="verified">Verified</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" name="notes" />
          </div>
        </Section>

        {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
        {state.success ? <p role="status" className="text-sm">{state.success}</p> : null}
        {state.fieldErrors ? (
          <div role="alert" className="space-y-1 text-sm text-destructive">
            {Object.entries(state.fieldErrors).flatMap(([field, messages]) =>
              messages.map((message) => <p key={`${field}-${message}`}>{message}</p>),
            )}
          </div>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Create prospect"}
        </Button>
      </form>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({
  label,
  name,
  type = "text",
  required,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type={type} required={required} />
    </div>
  );
}
