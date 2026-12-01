const STAGING_SUPABASE_REF = "rmtoaaxnuwsecmajhwjx";

export type VerificationConfidence = "high" | "low";
export type VerificationOutcome = "verified" | "mismatch";

export function resolveVerificationOutcome(args: {
  declaredType: string | null;
  detectedType: string;
  confidence: VerificationConfidence;
}): VerificationOutcome {
  if (args.detectedType === "OTHER" || args.confidence !== "high") {
    return "mismatch";
  }

  if (
    args.declaredType &&
    args.declaredType !== "OTHER" &&
    args.declaredType !== args.detectedType
  ) {
    return "mismatch";
  }

  return "verified";
}

/** The deterministic AI stub is allowed only on the known staging project. */
export function canUseAiStub(supabaseUrl: string): boolean {
  try {
    return new URL(supabaseUrl).hostname === `${STAGING_SUPABASE_REF}.supabase.co`;
  } catch {
    return false;
  }
}

/**
 * Accept only real ISO calendar dates. A regex alone accepts impossible dates
 * such as 2026-02-31, which must never influence document-validity decisions.
 */
export function isValidIsoCalendarDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;

  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export type VerificationProvider = "gemini" | "anthropic" | "stub";

/**
 * No provider is selected implicitly. External AI processing must be an
 * explicit deployment configuration decision.
 */
export function resolveVerificationProvider(
  value: string | null | undefined,
): VerificationProvider | null {
  const configured = value?.trim().toLowerCase();
  if (configured === "gemini" || configured === "anthropic" || configured === "stub") {
    return configured;
  }
  return null;
}
