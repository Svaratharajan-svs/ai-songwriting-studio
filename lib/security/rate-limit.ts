import { db } from "@/lib/db";
import { userRateLimits } from "@/lib/db/schema";
import { sql } from "drizzle-orm";
import { AppError } from "@/lib/errors/api-error";
import "dotenv/config";
// PostgreSQL-backed fixed window, shared by all application instances.
export async function enforceGenerationRateLimit(userId: string) {
  const limit = Math.max(1, Number(process.env.GENERATION_RATE_LIMIT || 5));
  const windowStart = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const [row] = await db
    .insert(userRateLimits)
    .values({ userId, windowStart, requestCount: 1 })
    .onConflictDoUpdate({
      target: [userRateLimits.userId, userRateLimits.windowStart],
      set: { requestCount: sql`${userRateLimits.requestCount} + 1` },
    })
    .returning({ count: userRateLimits.requestCount });
  if ((row?.count ?? 1) > limit)
    throw new AppError(
      "RATE_LIMITED",
      "Too many requests. Please try again later.",
      429,
    );
}
