import { requireUser } from "@/lib/auth/require-user";
import { getCredits } from "@/lib/credits/service";
import { errorResponse } from "@/lib/errors/api-error";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
export async function GET() {
  try {
    const userId = await requireUser();
    const [user] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return Response.json({
      success: true,
      user,
      credits: await getCredits(userId),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
