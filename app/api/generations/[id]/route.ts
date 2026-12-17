import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { generations } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth/require-user";
import { AppError, errorResponse } from "@/lib/errors/api-error";
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUser();
    const { id } = await context.params;
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    )
      throw new AppError(
        "NOT_FOUND",
        "The requested resource was not found.",
        404,
      );
    const [generation] = await db
      .select()
      .from(generations)
      .where(and(eq(generations.id, id), eq(generations.userId, userId)))
      .limit(1);
    if (!generation)
      throw new AppError(
        "NOT_FOUND",
        "The requested resource was not found.",
        404,
      );
    return Response.json({ success: true, generation });
  } catch (error) {
    return errorResponse(error);
  }
}
