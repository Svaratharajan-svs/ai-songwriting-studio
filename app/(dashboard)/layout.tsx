import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { getCredits } from "@/lib/credits/service";
import { AppShell } from "@/components/dashboard/app-shell";
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const userId = await getSessionUser();
  if (!userId) redirect("/login");
  const [user] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) redirect("/login");
  const credits = await getCredits(userId);
  return (
    <AppShell email={user.email} credits={credits}>
      {children}
    </AppShell>
  );
}
