import { describe, expect, test } from "bun:test";
import { resolveSupabaseEnvironment } from "./supabase-environment";

describe("Supabase deployment environment selection", () => {
  test("Vercel Preview defaults to staging, ignoring shared Production variables", () => {
    const result = resolveSupabaseEnvironment({
      vercelEnv: "preview",
      defaultUrl: "https://shared-production.supabase.co",
      defaultKey: "production-key",
    });
    expect(result.url).toBe("https://rmtoaaxnuwsecmajhwjx.supabase.co");
    expect(result.key.startsWith("sb_publishable_")).toBe(true);
    expect(result.url).not.toBe("https://shared-production.supabase.co");
    expect(result.key).not.toBe("production-key");
  });

  test("Preview-specific overrides take precedence over safe staging defaults", () => {
    const result = resolveSupabaseEnvironment({
      vercelEnv: "preview",
      previewUrl: "https://preview-override.supabase.co",
      previewKey: "preview-override-key",
      defaultUrl: "https://production.supabase.co",
      defaultKey: "production-key",
    });
    expect(result).toEqual({
      url: "https://preview-override.supabase.co",
      key: "preview-override-key",
    });
  });

  test("Production retains its existing environment variables", () => {
    const result = resolveSupabaseEnvironment({
      vercelEnv: "production",
      previewUrl: "https://staging.supabase.co",
      previewKey: "staging-key",
      defaultUrl: "https://production.supabase.co",
      defaultKey: "production-key",
    });
    expect(result).toEqual({
      url: "https://production.supabase.co",
      key: "production-key",
    });
  });

  test("local development retains its configured environment variables", () => {
    const result = resolveSupabaseEnvironment({
      defaultUrl: "http://127.0.0.1:54321",
      defaultKey: "local-key",
    });
    expect(result).toEqual({
      url: "http://127.0.0.1:54321",
      key: "local-key",
    });
  });
});
