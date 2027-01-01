import { PublicProposalView } from "@/features/deals/public-proposal-view";

export const dynamic = "force-dynamic";

export default async function PublicProposalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <main className="min-h-screen bg-gradient-to-br from-background via-background to-muted/40 px-4 py-12">
      <PublicProposalView token={token} />
    </main>
  );
}
