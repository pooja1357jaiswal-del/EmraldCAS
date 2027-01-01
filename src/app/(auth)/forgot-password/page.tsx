"use client";

import Link from "next/link";
import { useActionState } from "react";
import { forgotPasswordAction, type AuthActionState } from "../auth-actions";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ForgotPasswordPage() {
  const [state, formAction, pending] = useActionState<
    AuthActionState,
    FormData
  >(forgotPasswordAction, {});

  return (
    <AuthCard title="Reset your password" description="Enter your work email to receive secure reset instructions.">
      <form action={formAction} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Work email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
        {state.success ? (
          <p role="status" className="text-sm text-foreground">{state.success}</p>
        ) : null}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Sending..." : "Send reset instructions"}
        </Button>
        <Link href="/login" className="block text-center text-sm text-muted-foreground hover:text-foreground">
          Back to sign in
        </Link>
      </form>
    </AuthCard>
  );
}
