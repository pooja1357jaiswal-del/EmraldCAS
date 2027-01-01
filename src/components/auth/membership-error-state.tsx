"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { logoutAction } from "@/app/(auth)/auth-actions";
import { Button } from "@/components/ui/button";
import type { MembershipErrorReason } from "@/lib/auth/authorization";

const REASON_COPY: Record<
  MembershipErrorReason,
  { title: string; description: string }
> = {
authentication_required: {
  title: "Sign-in required",
  description: "Your session has expired or is invalid. Sign in again to continue.",
},
organization_required: {
  title: "Organization membership required",
  description: "Your account is not currently a member of an organization.",
},
database_error: {
    title: "Organization access is unavailable",
  description: "Membership information could not be loaded due to a temporary database error.",
  },
};

export function MembershipErrorState({
  reason = "database_error",
  code,
}: {
  reason?: MembershipErrorReason;
  code?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [signingOut, setSigningOut] = useState(false);

  const copy = REASON_COPY[reason] ?? REASON_COPY.database_error;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-md rounded-xl border bg-card/80 p-6 text-center shadow-sm backdrop-blur">
        <AlertTriangle className="mx-auto mb-3 h-9 w-9 text-amber-500" />
        <h1 className="text-lg font-semibold">{copy.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{copy.description}</p>
        {code ? (
          <p className="mt-2 font-mono text-xs text-muted-foreground">
            Diagnostic code: {code}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={isPending}
            onClick={() => {
              startTransition(() => {
                router.refresh();
              });
            }}
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${isPending ? "animate-spin" : ""}`}
            />
            {isPending ? "Retrying..." : "Retry"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={signingOut}
            onClick={async () => {
              setSigningOut(true);
              await logoutAction();
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
    </main>
  );
}
