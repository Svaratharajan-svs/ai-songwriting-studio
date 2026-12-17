import { AppError } from "@/lib/errors/api-error";
import "dotenv/config";
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expected = process.env.APP_URL
    ? new URL(process.env.APP_URL).origin
    : new URL(request.url).origin;
  if (origin && origin !== expected)
    throw new AppError(
      "FORBIDDEN_ORIGIN",
      "Request origin is not allowed.",
      403,
    );
}
export function readIdempotencyKey(request: Request) {
  const key = request.headers.get("idempotency-key");
  if (
    !key ||
    key.length < 8 ||
    key.length > 128 ||
    !/^[A-Za-z0-9._:-]+$/.test(key)
  )
    throw new AppError(
      "VALIDATION_ERROR",
      "A valid Idempotency-Key header is required.",
      400,
    );
  return key;
}

export async function readBodyLimited(
  request: Request,
  maxBytes = 8_192,
): Promise<string> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes)
    throw new AppError("PAYLOAD_TOO_LARGE", "Request is too large.", 413);
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let result = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new AppError("PAYLOAD_TOO_LARGE", "Request is too large.", 413);
      }
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
    return result;
  } finally {
    reader.releaseLock();
  }
}
