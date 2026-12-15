import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  getStoreMode,
  listBillsForUser,
  listChannelsForUser,
  listDemoUsers,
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

  const demoUsers = listDemoUsers();
  const initialFriends = listFriendsForUser(user.id);
  const initialBills = listBillsForUser(user);
  const initialChannels = listChannelsForUser(user.id);
  const initialRecurringRules = listRecurringRulesForUser(user.id);

  return (
    <HostDashboard
      currentUser={user}
      demoUsers={demoUsers}
      initialFriends={initialFriends}
      initialBills={initialBills}
      initialChannels={initialChannels}
      initialRecurringRules={initialRecurringRules}
      storeMode={getStoreMode()}
    />
  );
}
