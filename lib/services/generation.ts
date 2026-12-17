import { createHash } from "node:crypto";
import { AppError } from "@/lib/errors/api-error";
import { groqProvider, type AIProvider } from "@/lib/ai/provider";
import {
  markGenerating,
  reserveCredits,
  finalizeGeneration,
  refundGeneration,
  type GenerationKind,
  getCredits,
} from "@/lib/credits/service";

export async function generateContent(args: {
  userId: string;
  type: GenerationKind;
  input: Record<string, unknown>;
  idempotencyKey: string;
  provider?: AIProvider;
}) {
  const provider = args.provider ?? groqProvider;
  const requestHash = createHash("sha256")
    .update(JSON.stringify({ type: args.type, input: args.input }))
    .digest("hex");
  const reserved = await reserveCredits({
    userId: args.userId,
    type: args.type,
    idempotencyKey: args.idempotencyKey,
    requestHash,
  });
  if (reserved.replay) {
    if (reserved?.generation)
      return {
        generation: reserved?.generation,
        balance: reserved.balance,
        replay: true,
      };
    if (["RESERVED", "GENERATING", "UNKNOWN"].includes(reserved.attempt.status)){
      throw new AppError(
        "GENERATION_IN_PROGRESS",
        "This request is already being processed. Please check your history shortly.",
        409,
      );
    }
    throw new AppError(
      "GENERATION_ALREADY_PROCESSED",
      "This idempotent request has already been processed.",
      409,
    );
  }
  await markGenerating(reserved.attempt.id);

  let result: { content: string; requestId?: string };
  try {
    result =
      args.type === "lyrics"
        ? await provider.generateLyrics(args.input as never)
        : await provider.generateMusicPrompt(args.input as never);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown provider failure";
    const status =
      error && typeof error === "object" && "status" in error
        ? Number((error as { status?: unknown }).status)
        : 0;
    const uncertain =
      status >= 500 ||
      /timeout|timed out|connection|socket|network|fetch failed|econnreset|eai_again|server error|internal server error/i.test(
        message,
      );
    if (uncertain) {
      const { db } = await import("@/lib/db");
      const { generationAttempts } = await import("@/lib/db/schema");
      const { eq } = await import("drizzle-orm");
      await db
        .update(generationAttempts)
        .set({
          status: "UNKNOWN",
          errorMessage:
            "Provider outcome is uncertain; reconciliation required.",
          updatedAt: new Date(),
        })
        .where(eq(generationAttempts.id, reserved.attempt.id));
      throw new AppError(
        "GENERATION_OUTCOME_UNKNOWN",
        "The provider response could not be confirmed. Credits remain reserved while the request is reconciled.",
        503,
      );
    }
    await refundGeneration(
      reserved.attempt.id,
      args.userId,
      "AI provider failed",
    );
    throw new AppError(
      "AI_PROVIDER_ERROR",
      "Content generation is temporarily unavailable. Your reserved credits have been returned.",
      502,
    );
  }

  // Provider success is now known. If persistence fails, retain the reservation for reconciliation;
  // never refund after a successful external generation merely because our DB write failed.
  try {
    const generation = await finalizeGeneration({
      attemptId: reserved.attempt.id,
      userId: args.userId,
      type: args.type,
      input: args.input,
      content: result.content,
      providerRequestId: result.requestId,
    });
    return {
      generation,
      balance: await getCredits(args.userId),
      replay: false,
    };
  } catch {
    const { db } = await import("@/lib/db");
    const { generationAttempts } = await import("@/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    await db
      .update(generationAttempts)
      .set({
        status: "UNKNOWN",
        errorMessage:
          "Provider succeeded but result persistence requires reconciliation.",
        updatedAt: new Date(),
      })
      .where(eq(generationAttempts.id, reserved.attempt.id));
    throw new AppError(
      "GENERATION_OUTCOME_UNKNOWN",
      "Generation completed but could not be saved. Credits remain reserved while the result is reconciled.",
      503,
    );
  }
}
