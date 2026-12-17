import { requireUser } from "@/lib/auth/require-user";
import { getCredits } from "@/lib/credits/service";
import { errorResponse } from "@/lib/errors/api-error";
export async function GET() {
  try {
    const userId = await requireUser();
    return Response.json({ success: true, credits: await getCredits(userId) });
  } catch (error) {
    return errorResponse(error);
  }
}
