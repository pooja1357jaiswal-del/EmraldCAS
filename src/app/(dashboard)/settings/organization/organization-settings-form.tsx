"use client";

import { useActionState } from "react";
import { updateOrganizationAction, type ModuleActionState } from "../../organization-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type OrganizationRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
};

export function OrganizationSettingsForm({
  organization,
}: {
  organization: OrganizationRow;
}) {
  const [state, formAction, pending] = useActionState<ModuleActionState, FormData>(
    updateOrganizationAction,
    {},
  );

  return (
    <form action={formAction} className="rounded-lg border bg-card p-5 shadow-sm">
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Organization name" name="name" defaultValue={organization.name} required />
        <Field label="Organization slug" name="slug" defaultValue={organization.slug} required />
        <Field label="Website" name="website" type="url" defaultValue={organization.website ?? ""} />
        <Field label="Business email" name="email" type="email" defaultValue={organization.email ?? ""} />
        <Field label="Phone" name="phone" type="tel" defaultValue={organization.phone ?? ""} />
        <Field label="Country" name="country" defaultValue={organization.country ?? ""} />
        <Field label="State" name="state" defaultValue={organization.state ?? ""} />
        <Field label="City" name="city" defaultValue={organization.city ?? ""} />
        <Field label="Postal code" name="postal_code" defaultValue={organization.postal_code ?? ""} />
        <Field label="Logo URL" name="logo_url" type="url" defaultValue={organization.logo_url ?? ""} />
        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="description">Description</Label>
          <Textarea id="description" name="description" defaultValue={organization.description ?? ""} />
        </div>
        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="address">Address</Label>
          <Textarea id="address" name="address" defaultValue={organization.address ?? ""} />
        </div>
      </div>
      {state.error ? <p role="alert" className="mt-4 text-sm text-destructive">{state.error}</p> : null}
      {state.success ? <p role="status" className="mt-4 text-sm">{state.success}</p> : null}
      <Button type="submit" className="mt-5" disabled={pending}>
        {pending ? "Saving..." : "Save organization"}
      </Button>
    </form>
  );
}

function Field({
  label,
  name,
  type = "text",
  defaultValue,
  required,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type={type} defaultValue={defaultValue} required={required} />
    </div>
  );
}
