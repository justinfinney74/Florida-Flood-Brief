import { notFound } from "next/navigation";
import { SharedBriefClient } from "@/components/SharedBriefClient";
import { getBriefShare } from "@/lib/store";
import { IP_SHORT } from "@/lib/legal";

export const runtime = "nodejs";

export default async function SharedBriefPage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const { shareId } = await params;
  const share = await getBriefShare(shareId);
  if (!share) notFound();

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8">
      <header className="no-print mb-6">
        <p className="text-xs uppercase tracking-[0.16em] text-[#2a9d8f]">
          Shared property brief
        </p>
        <h1 className="mt-1 font-display text-3xl text-[#f4f7f5]">{share.address}</h1>
        <p className="mt-2 text-[10px] text-[#9bb0b8]/70">{IP_SHORT}</p>
      </header>
      <SharedBriefClient report={share.report} />
    </main>
  );
}
