export const CREDITS_EXHAUSTED_CODE = "credits_exhausted";

export class CreditsExhaustedError extends Error {
  constructor(message = CREDITS_EXHAUSTED_CODE) {
    super(message);
    this.name = "CreditsExhaustedError";
  }
}

export function isOpenAICreditsOrAuthError(e: unknown): boolean {
  const status = (e as { status?: number })?.status;
  const code = (e as { code?: string })?.code;
  if (status === 401) return true;
  if (status === 429 && code === "insufficient_quota") return true;
  return false;
}

export function isAnthropicCreditsOrAuthError(e: unknown): boolean {
  const status = (e as { status?: number })?.status;
  const message =
    e instanceof Error
      ? e.message
      : String((e as { message?: string })?.message ?? "");
  if (status === 401) return true;
  if (status === 400 && /credit balance is too low/i.test(message)) return true;
  return false;
}
