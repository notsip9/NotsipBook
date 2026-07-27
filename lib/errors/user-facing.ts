const TECHNICAL_ERROR_PATTERN =
  /(?:failed to fetch|networkerror|load failed|https?:\/\/|s3[.-]|backblaze|amazonaws|stack trace|prisma|postgres|redis|upstash|railway|vercel|econn|enotfound|etimedout|eacces|eperm|enoent|sqlstate|node_modules|cannot read propert|is not a function|undefined is not|invalid .* invocation|typeerror:|referenceerror:|syntaxerror:)/i;

export function isSafeUserFacingMessage(message: unknown) {
  if (typeof message !== "string") {
    return false;
  }

  const normalized = message.trim();
  return (
    normalized.length > 0 &&
    normalized.length <= 240 &&
    !TECHNICAL_ERROR_PATTERN.test(normalized)
  );
}

export function getUserFacingErrorMessage(error: unknown, fallback: string) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";

  return isSafeUserFacingMessage(message) ? message.trim() : fallback;
}
