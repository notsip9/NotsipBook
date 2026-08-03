export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
    public readonly code = "BAD_REQUEST",
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(message, 400, "BAD_REQUEST", details);

export const unauthorized = (message = "Unauthorized") =>
  new AppError(message, 401, "UNAUTHORIZED");

export const forbidden = (message = "Forbidden") => new AppError(message, 403, "FORBIDDEN");

export const notFound = (message = "Not found") => new AppError(message, 404, "NOT_FOUND");

export const conflict = (message: string, details?: unknown) =>
  new AppError(message, 409, "CONFLICT", details);

export const rateLimited = (message = "Too many requests") =>
  new AppError(message, 429, "RATE_LIMITED");

export const serviceUnavailable = (message = "The service is temporarily unavailable.") =>
  new AppError(message, 503, "SERVICE_UNAVAILABLE");
