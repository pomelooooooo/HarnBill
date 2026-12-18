import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  getStoreMode,
  listBillsForUser,
  listChannelsForUser,
  listFriendsForUser,
  listRecurringRulesForUser,
} from "@/lib/store";
import HostDashboard from "@/components/HostDashboard";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const [initialFriends, initialBills, initialChannels, initialRecurringRules] =
    await Promise.all([
      listFriendsForUser(user.id),
      listBillsForUser(user),
      listChannelsForUser(user.id),
      Promise.resolve(listRecurringRulesForUser(user.id)),
    ]);

  return (
    <HostDashboard
      currentUser={user}
      initialFriends={initialFriends}
      initialBills={initialBills}
      initialChannels={initialChannels}
      initialRecurringRules={initialRecurringRules}
      storeMode={getStoreMode()}
    />
  );
}
