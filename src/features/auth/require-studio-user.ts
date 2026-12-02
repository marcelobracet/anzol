import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { STUDIO_LOGIN_PATH } from "@/features/routing/resolve-route";
import { SESSION_COOKIE } from "./session";
import { authenticateStudio } from "./studio-auth";

export async function requireStudioUser(): Promise<{ email: string }> {
  const result = await authenticateStudio((await cookies()).get(SESSION_COOKIE)?.value);
  if (!result.ok) redirect(STUDIO_LOGIN_PATH);
  return { email: result.email };
}
