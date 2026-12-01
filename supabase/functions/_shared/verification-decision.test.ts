import {
  canUseAiStub,
  isValidIsoCalendarDate,
  resolveVerificationOutcome,
  resolveVerificationProvider,
} from "./verification-decision.ts";

Deno.test("high-confidence matching document type can be verified", () => {
  if (
    resolveVerificationOutcome({
      declaredType: "TAX_CLEARANCE_CERTIFICATE",
      detectedType: "TAX_CLEARANCE_CERTIFICATE",
      confidence: "high",
    }) !== "verified"
  ) {
    throw new Error("matching high-confidence document should verify");
  }
});

Deno.test("type mismatch always requires review", () => {
  if (
    resolveVerificationOutcome({
      declaredType: "TAX_CLEARANCE_CERTIFICATE",
      detectedType: "CAC_CERTIFICATE",
      confidence: "high",
    }) !== "mismatch"
  ) {
    throw new Error("type mismatch must not verify");
  }
});

Deno.test("low-confidence result always requires review", () => {
  if (
    resolveVerificationOutcome({
      declaredType: "TAX_CLEARANCE_CERTIFICATE",
      detectedType: "TAX_CLEARANCE_CERTIFICATE",
      confidence: "low",
    }) !== "mismatch"
  ) {
    throw new Error("low-confidence result must not verify");
  }
});

Deno.test("OTHER classification always requires review", () => {
  if (
    resolveVerificationOutcome({
      declaredType: null,
      detectedType: "OTHER",
      confidence: "high",
    }) !== "mismatch"
  ) {
    throw new Error("OTHER classification must not verify");
  }
});

Deno.test("unknown declared type does not block high-confidence detection", () => {
  if (
    resolveVerificationOutcome({
      declaredType: "OTHER",
      detectedType: "CAC_CERTIFICATE",
      confidence: "high",
    }) !== "verified"
  ) {
    throw new Error("high-confidence result with unknown declared type should verify");
  }
});

Deno.test("AI stub is forbidden for production Supabase URL", () => {
  if (canUseAiStub("https://itqepknvdiedldcyunig.supabase.co")) {
    throw new Error("production Supabase URL accepted AI stub");
  }
});

Deno.test("AI stub is allowed for staging Supabase URL", () => {
  if (!canUseAiStub("https://rmtoaaxnuwsecmajhwjx.supabase.co")) {
    throw new Error("staging Supabase URL rejected AI stub");
  }
});

Deno.test("AI stub is rejected for unknown Supabase projects", () => {
  if (canUseAiStub("https://example.supabase.co")) {
    throw new Error("unknown Supabase project accepted AI stub");
  }
});

Deno.test("ISO expiry dates must be real calendar dates", () => {
  const valid = ["2024-02-29", "2026-02-28", "2026-12-31", "2000-02-29"];
  const invalid = [
    "2026-02-29",
    "2026-02-31",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "2026-01-32",
    "0000-01-01",
    "26-01-01",
    "2026-1-01",
    "",
    null,
    20260101,
  ];
  for (const value of valid) {
    if (!isValidIsoCalendarDate(value)) throw new Error("Expected valid date: " + value);
  }
  for (const value of invalid) {
    if (isValidIsoCalendarDate(value)) throw new Error("Accepted invalid date: " + String(value));
  }
});

Deno.test("verification AI provider must be explicitly configured", () => {
  if (resolveVerificationProvider(undefined) !== null) {
    throw new Error("Missing AI_PROVIDER must not select a paid provider implicitly.");
  }
  if (resolveVerificationProvider(null) !== null || resolveVerificationProvider("") !== null) {
    throw new Error("Empty AI_PROVIDER must not select a provider.");
  }
  if (resolveVerificationProvider("unexpected") !== null) {
    throw new Error("Unknown AI_PROVIDER must be rejected.");
  }
  for (const provider of ["gemini", "anthropic", "stub"] as const) {
    if (resolveVerificationProvider(provider) !== provider) {
      throw new Error("Explicit provider was not accepted: " + provider);
    }
  }
  if (resolveVerificationProvider(" GEMINI ") !== "gemini") {
    throw new Error("Provider configuration should be normalized.");
  }
});
