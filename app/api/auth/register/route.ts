import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { users, userCredits, creditTransactions } from "@/lib/db/schema";
import { createSession } from "@/lib/auth/session";
import { AppError, errorResponse } from "@/lib/errors/api-error";
import { assertSameOrigin, readBodyLimited } from "@/lib/security/request";

const schema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((v) => v.toLowerCase()),
    password: z
      .string()
      .min(10)
      .max(72)
      .regex(/[a-z]/)
      .regex(/[A-Z]/)
      .regex(/[0-9]/)
      .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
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
        "Please provide a valid email and a password with at least 10 characters, including upper-case, lower-case, and a number.",
        400,
      );
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({ email: parsed.data.email, passwordHash })
        .returning({ id: users.id, email: users.email });
      await tx.insert(userCredits).values({ userId: created.id, balance: 10 });
      await tx
        .insert(creditTransactions)
        .values({
          userId: created.id,
          transactionType: "INITIAL_GRANT",
          amount: 10,
        });
      return created;
    });
    await createSession(user.id);
    return Response.json({ success: true, user }, { status: 201 });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code: string }).code === "23505"
    )
      return Response.json(
        {
          success: false,
          error: {
            code: "EMAIL_EXISTS",
            message: "An account with this email already exists.",
          },
        },
        { status: 409 },
      );
    return errorResponse(error);
  }
}
