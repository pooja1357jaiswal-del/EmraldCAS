import { PublicBookingForm } from "@/features/meetings/public-booking-form";

export const dynamic = "force-dynamic";

export default async function PublicBookPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <main className="min-h-screen bg-gradient-to-br from-background via-background to-muted/40 px-4 py-12">
      <PublicBookingForm slug={slug} />
    </main>
  );
}
