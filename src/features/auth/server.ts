import "server-only";
import { devMemoryEnabled, devMemoryStore } from "@/lib/dev/memory-store";
import { authEnv } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createAuthService } from "./auth-service";
import { createSupabaseAuthStore } from "./supabase-store";

export function authService() {
  const store = devMemoryEnabled() ? devMemoryStore().auth : createSupabaseAuthStore(supabaseAdmin());
  return createAuthService({ ...store, allowedEmails: authEnv().STUDIO_ALLOWED_EMAILS });
}
