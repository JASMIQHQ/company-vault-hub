const STAGING_SUPABASE_URL = "https://rmtoaaxnuwsecmajhwjx.supabase.co";
const STAGING_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_mYy7yluAFfyKb2DFcJ7ooA_uyDxm4JN";

export interface SupabaseEnvironmentInput {
  vercelEnv?: string;
  defaultUrl?: string;
  defaultKey?: string;
}

/**
 * Vercel Preview is hard-pinned to the non-production staging project.
 * Preview environment overrides are intentionally not accepted, preventing
 * a shared or misconfigured variable from redirecting Preview to Production.
 * Production and local development continue using their existing settings.
 * The publishable key is designed for browser use; access remains governed by RLS.
 */
export function resolveSupabaseEnvironment(input: SupabaseEnvironmentInput) {
  if (input.vercelEnv === "preview") {
    return {
      url: STAGING_SUPABASE_URL,
      key: STAGING_SUPABASE_PUBLISHABLE_KEY,
    };
  }

  return {
    url: input.defaultUrl?.trim() || "",
    key: input.defaultKey?.trim() || "",
  };
}
