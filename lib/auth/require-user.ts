import { getSessionUser } from "./session";
import { AppError } from "@/lib/errors/api-error";
export async function requireUser() {
  const userId = await getSessionUser();
  if (!userId)
    throw new AppError(
      "UNAUTHENTICATED",
      "Please log in to generate content.",
      401,
    );
  return userId;
}
