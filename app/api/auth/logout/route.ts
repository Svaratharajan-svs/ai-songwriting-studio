import { destroySession } from "@/lib/auth/session";
import { errorResponse } from "@/lib/errors/api-error";
import { assertSameOrigin } from "@/lib/security/request";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await destroySession();
    return Response.json({ success: true });
  } catch (error) {
    return errorResponse(error);
  }
}
