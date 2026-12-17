import { z } from "zod";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createSession } from "@/lib/auth/session";
import { AppError, errorResponse } from "@/lib/errors/api-error";
import { assertSameOrigin, readBodyLimited } from "@/lib/security/request";

const schema = z
  .object({
    email: z.string().email().max(254),
    password: z.string().min(1).max(72),
  })
  .strict();
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const raw = await readBodyLimited(request, 4_096);
    const body = (() => {
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    })();
    const parsed = schema.safeParse(body);
    if (!parsed.success)
      throw new AppError(
        "VALIDATION_ERROR",
        "Please check your email and password.",
        400,
      );
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, parsed.data.email.toLowerCase()))
      .limit(1);
    if (
      !user ||
      !(await bcrypt.compare(parsed.data.password, user.passwordHash))
    )
      throw new AppError(
        "INVALID_CREDENTIALS",
        "Email or password is incorrect.",
        401,
      );
    await createSession(user.id);
    return Response.json({
      success: true,
      user: { id: user.id, email: user.email },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
