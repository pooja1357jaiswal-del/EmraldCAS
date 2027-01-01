import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="flex h-14 items-center justify-between border-b border-border/80 px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-md border border-emerald-500/30 bg-emerald-500/15 text-xs font-bold text-emerald-400">
            EC
          </span>
          <span className="text-sm font-semibold tracking-wide">EMRALD CAS</span>
        </div>
        <span className="text-xs text-muted-foreground">Client Acquisition OS</span>
      </header>

      <main className="liquid-shell flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-4">
          <Card className="border-border/80 bg-card/95 shadow-2xl">
            <CardHeader>
              <CardTitle className="text-xl tracking-tight">{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent>{children}</CardContent>
          </Card>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-emerald-400" />
            Protected by MongoDB session and organization-scoped authorization
          </p>
        </div>
      </main>
    </div>
  );
}
