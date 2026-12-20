import { getCurrentUser } from "@/lib/auth";
import { getInviteInfo } from "@/lib/store";
import { InviteAcceptClient } from "@/components/InviteAcceptClient";

export const dynamic = "force-dynamic";

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ bill?: string }>;
}) {
  const { code } = await params;
  const { bill } = await searchParams;
  const currentUser = await getCurrentUser();
  const invite = await getInviteInfo(code, bill, currentUser?.id);

  return (
    <InviteAcceptClient
      code={code}
      invite={invite}
      initialInvite={invite}
      currentUser={currentUser}
      billId={bill ?? null}
    />
  );
}
