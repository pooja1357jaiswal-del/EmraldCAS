import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";

export default function VerifyEmailPage() {
  return (
    <AuthCard
      title="Verify your email"
      description="Open the secure verification link sent to your email."
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Your account is not ready until email verification is complete.
          If a link is invalid or expired, request a new verification or password reset email.
        </p>
        <Button asChild className="w-full">
          <Link href="/login">Return to sign in</Link>
        </Button>
      </div>
    </AuthCard>
  );
}
