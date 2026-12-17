import { musicPromptSchema } from "@/lib/validation/generation";
import { requireUser } from "@/lib/auth/require-user";
import { generateContent } from "@/lib/services/generation";
import { AppError, errorResponse } from "@/lib/errors/api-error";
import {
  assertSameOrigin,
  readIdempotencyKey,
  readBodyLimited,
} from "@/lib/security/request";
import { enforceGenerationRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const userId = await requireUser();
    assertSameOrigin(request);
    await enforceGenerationRateLimit(userId);
    const raw = await readBodyLimited(request);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new AppError("VALIDATION_ERROR", "Please check your input.", 400);
    }
    const parsed = musicPromptSchema.safeParse(body);
    if (!parsed.success)
      throw new AppError(
        "VALIDATION_ERROR",
        "Please check your input.",
        400,
        parsed.error.flatten(),
      );
    const result = await generateContent({
      userId,
      type: "music_prompt",
      input: parsed.data,
      idempotencyKey: readIdempotencyKey(request),
    });
    return Response.json({
      success: true,
      generation: result.generation,
      credits: result.balance,
      replay: result.replay,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
