import { and, desc, eq, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { generations } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth/require-user";
import { errorResponse } from "@/lib/errors/api-error";
export async function GET(request: Request) {
  try {
    const userId = await requireUser();
    const url = new URL(request.url);
    const limit = Math.min(
      50,
      Math.max(1, Number(url.searchParams.get("limit") || 20)),
    );
    const cursor = url.searchParams.get("before");
    const rows = await db
      .select()
      .from(generations)
      .where(
        cursor
          ? and(
              eq(generations.userId, userId),
              lt(generations.createdAt, new Date(cursor)),
            )
          : eq(generations.userId, userId),
      )
      .orderBy(desc(generations.createdAt))
      .limit(limit);
    return Response.json({ success: true, generations: rows });
  } catch (error) {
    return errorResponse(error);
  }
}
