const STAGING_SUPABASE_URL = "https://rmtoaaxnuwsecmajhwjx.supabase.co";
const STAGING_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_mYy7yluAFfyKb2DFcJ7ooA_uyDxm4JN";

export interface SupabaseEnvironmentInput {
  vercelEnv?: string;
  previewUrl?: string;
  previewKey?: string;
  defaultUrl?: string;
  defaultKey?: string;
}

/**
 * Vercel Preview is deliberately pinned to the non-production staging project.
 * Production and local development continue using their existing settings.
 * The publishable key is designed for browser use; access remains governed by RLS.
 */
export function resolveSupabaseEnvironment(input: SupabaseEnvironmentInput) {
  if (input.vercelEnv === "preview") {
    return {
      url: input.previewUrl?.trim() || STAGING_SUPABASE_URL,
      key: input.previewKey?.trim() || STAGING_SUPABASE_PUBLISHABLE_KEY,
    };
  }

  return {
    url: input.defaultUrl?.trim() || "",
    key: input.defaultKey?.trim() || "",
  };
}
