"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signupAction, type AuthActionState } from "../auth-actions";
import { AuthCard } from "@/components/auth/auth-card";
import { PasswordField } from "@/components/auth/password-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SignupPage() {
  const [state, formAction, pending] = useActionState<
    AuthActionState,
    FormData
  >(signupAction, {});

  return (
    <AuthCard title="Create your EMRALD CAS account" description="Set up your profile and organization.">
      <form action={formAction} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="fullName">Full name</Label>
          <Input id="fullName" name="fullName" autoComplete="name" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Work email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="organizationName">Organization / company name</Label>
          <Input id="organizationName" name="organizationName" autoComplete="organization" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phone">Phone number (optional)</Label>
          <Input id="phone" name="phone" type="tel" autoComplete="tel" />
        </div>
        <PasswordField label="Password" name="password" autoComplete="new-password" />
        <PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" />
        {state.error ? (
          <p role="alert" className="text-sm text-destructive">{state.error}</p>
        ) : null}
        {state.fieldErrors ? (
          <div role="alert" className="space-y-1 text-sm text-destructive">
            {Object.entries(state.fieldErrors).flatMap(([field, messages]) =>
              messages.map((message) => (
                <p key={`${field}-${message}`}>{message}</p>
              )),
            )}
          </div>
        ) : null}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Creating account..." : "Create account"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-foreground hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthCard>
  );
}
