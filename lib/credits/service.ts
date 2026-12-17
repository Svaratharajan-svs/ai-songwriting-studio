import { and, eq, inArray, InferSelectModel, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  creditTransactions,
  generationAttempts,
  generations,
  userCredits,
} from "@/lib/db/schema";
import { AppError } from "@/lib/errors/api-error";

export const CREDIT_COST = { lyrics: 5, music_prompt: 2 } as const;
export type GenerationKind = keyof typeof CREDIT_COST;
type GenerationAttempt = InferSelectModel<typeof generationAttempts>;
type Generation = InferSelectModel<typeof generations>;

type NewReservation = {
  attempt: GenerationAttempt;
  balance: number;
  replay: false;
};

type ReplayedReservation = {
  attempt: GenerationAttempt;
  balance: number;
  replay: true;
  generation: Generation | undefined;
};

type ReserveCreditsResult = NewReservation | ReplayedReservation;
export async function getCredits(userId: string) {
  const [row] = await db
    .select({ balance: userCredits.balance })
    .from(userCredits)
    .where(eq(userCredits.userId, userId))
    .limit(1);
  return row?.balance ?? 0;
}

export async function reserveCredits(args: {
  userId: string;
  type: GenerationKind;
  idempotencyKey: string;
  requestHash: string;
}): Promise<ReserveCreditsResult> {
  const cost = CREDIT_COST[args.type];
  try {
    return await db.transaction(async (tx) => {
      const [attempt] = await tx
        .insert(generationAttempts)
        .values({
          userId: args.userId,
          generationType: args.type,
          creditCost: cost,
          status: "PENDING",
          idempotencyKey: args.idempotencyKey,
          requestHash: args.requestHash,
        })
        .returning();
      const [balance] = await tx
        .update(userCredits)
        .set({
          balance: sql`${userCredits.balance} - ${cost}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(userCredits.userId, args.userId),
            sql`${userCredits.balance} >= ${cost}`,
          ),
        )
        .returning({ balance: userCredits.balance });
      if (!balance){
        throw new AppError(
          "INSUFFICIENT_CREDITS",
          "You don't have enough credits.",
          402,
        );
      }
      await tx.insert(creditTransactions).values({
        userId: args.userId,
        generationAttemptId: attempt.id,
        transactionType: "RESERVATION",
        amount: -cost,
      });
      const [updated] = await tx
        .update(generationAttempts)
        .set({
          status: "RESERVED",
          reservedAt: new Date(),
          leaseExpiresAt: new Date(Date.now() + 5 * 60_000),
          updatedAt: new Date(),
        })
        .where(eq(generationAttempts.id, attempt.id))
        .returning();
      return { attempt: updated, balance: balance.balance, replay: false };
    });
  } catch (error) {
    // A duplicate idempotency key is resolved to the original attempt; it never reserves again.
    const [existing] = await db
      .select()
      .from(generationAttempts)
      .where(
        and(
          eq(generationAttempts.userId, args.userId),
          eq(generationAttempts.idempotencyKey, args.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) {
      if (existing.requestHash !== args.requestHash){
        throw new AppError(
          "IDEMPOTENCY_CONFLICT",
          "This idempotency key was already used with different input.",
          409,
        );
      }
      const [generation] = await db
        .select()
        .from(generations)
        .where(eq(generations.attemptId, existing.id))
        .limit(1);
      return {
        attempt: existing,
        balance: await getCredits(args.userId),
        replay: true,
        generation,
      };
    }
    throw error;
  }
}

export async function markGenerating(attemptId: string) {
  const [updated] = await db
    .update(generationAttempts)
    .set({ status: "GENERATING", updatedAt: new Date() })
    .where(
      and(
        eq(generationAttempts.id, attemptId),
        eq(generationAttempts.status, "RESERVED"),
      ),
    )
    .returning({ id: generationAttempts.id });
  if (!updated)
    throw new AppError(
      "GENERATION_STATE_CONFLICT",
      "This generation cannot be started.",
      409,
    );
}

export async function finalizeGeneration(args: {
  attemptId: string;
  userId: string;
  type: GenerationKind;
  input: unknown;
  content: string;
  providerRequestId?: string;
}) {
  return db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(generationAttempts)
      .where(
        and(
          eq(generationAttempts.id, args.attemptId),
          eq(generationAttempts.userId, args.userId),
        ),
      )
      .limit(1);
    if (!attempt)
      throw new AppError(
        "NOT_FOUND",
        "The requested resource was not found.",
        404,
      );
    if (attempt.status === "SUCCEEDED") {
      const [existing] = await tx
        .select()
        .from(generations)
        .where(eq(generations.attemptId, args.attemptId))
        .limit(1);
      return existing;
    }
    if (!["GENERATING", "RESERVED"].includes(attempt.status)){
      throw new AppError(
        "GENERATION_STATE_CONFLICT",
        "This generation cannot be finalized.",
        409,
      );
    }
    const [updated] = await tx
      .update(generationAttempts)
      .set({
        status: "SUCCEEDED",
        providerRequestId: args.providerRequestId ?? null,
        updatedAt: new Date(),
        leaseExpiresAt: null,
      })
      .where(
        and(
          eq(generationAttempts.id, args.attemptId),
          inArray(generationAttempts.status, ["GENERATING", "RESERVED"]),
        ),
      )
      .returning();
    if (!updated)
      throw new AppError(
        "GENERATION_STATE_CONFLICT",
        "This generation is already being finalized.",
        409,
      );
    const [generation] = await tx
      .insert(generations)
      .values({
        attemptId: args.attemptId,
        userId: args.userId,
        generationType: args.type,
        inputData: args.input as Record<string, unknown>,
        generatedContent: args.content,
      })
      .returning();
    await tx
      .insert(creditTransactions)
      .values({
        userId: args.userId,
        generationAttemptId: args.attemptId,
        transactionType: "FINALIZED",
        amount: 0,
      })
      .onConflictDoNothing();
    return generation;
  });
}

export async function refundGeneration(
  attemptId: string,
  userId: string,
  reason: string,
) {
  return db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(generationAttempts)
      .where(
        and(
          eq(generationAttempts.id, attemptId),
          eq(generationAttempts.userId, userId),
        ),
      )
      .limit(1);
    if (!attempt || !["RESERVED", "GENERATING"].includes(attempt.status))
      return false;
    const [changed] = await tx
      .update(generationAttempts)
      .set({
        status: "REFUNDED",
        errorMessage: reason.slice(0, 500),
        updatedAt: new Date(),
        leaseExpiresAt: null,
      })
      .where(
        and(
          eq(generationAttempts.id, attemptId),
          inArray(generationAttempts.status, ["RESERVED", "GENERATING"]),
        ),
      )
      .returning();
    if (!changed) return false;
    await tx
      .update(userCredits)
      .set({
        balance: sql`${userCredits.balance} + ${attempt.creditCost}`,
        updatedAt: new Date(),
      })
      .where(eq(userCredits.userId, userId));
    await tx
      .insert(creditTransactions)
      .values({
        userId,
        generationAttemptId: attemptId,
        transactionType: "REFUND",
        amount: attempt.creditCost,
      })
      .onConflictDoNothing();
    return true;
  });
}
