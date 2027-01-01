"use client";

import { useActionState } from "react";
import { resetPasswordAction, type AuthActionState } from "../auth-actions";
import { AuthCard } from "@/components/auth/auth-card";
import { PasswordField } from "@/components/auth/password-field";
import { Button } from "@/components/ui/button";

export default function ResetPasswordPage() {
  const [state, formAction, pending] = useActionState<
    AuthActionState,
    FormData
  >(resetPasswordAction, {});

  return (
    <AuthCard title="Choose a new password" description="Use a strong, unique password for EMRALD CAS.">
      <form action={formAction} className="space-y-4">
        <PasswordField label="New password" name="password" autoComplete="new-password" />
        <PasswordField label="Confirm new password" name="confirmPassword" autoComplete="new-password" />
        {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
        {state.fieldErrors ? (
          <div role="alert" className="space-y-1 text-sm text-destructive">
            {Object.entries(state.fieldErrors).flatMap(([field, messages]) =>
              messages.map((message) => <p key={`${field}-${message}`}>{message}</p>),
            )}
          </div>
        ) : null}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Updating password..." : "Update password"}
        </Button>
      </form>
    </AuthCard>
  );
}
