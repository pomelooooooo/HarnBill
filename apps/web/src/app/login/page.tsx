import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getStoreMode, listDemoUsers } from "@/lib/store";
import { LoginClient } from "@/components/LoginClient";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const user = await getCurrentUser();
  if (user) {
    const safeNext =
      next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    redirect(safeNext);
  }

  return (
    <LoginClient
      nextPath={next}
      demoUsers={listDemoUsers()}
      storeMode={getStoreMode()}
      error={error ?? null}
    />
  );
}
