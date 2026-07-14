const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

function coercePositiveInt(value: unknown, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }

  return Math.trunc(parsed);
}

export function getPagination(input: Record<string, unknown> | undefined) {
  const page = coercePositiveInt(input?.page, 1);
  const requestedLimit = coercePositiveInt(input?.limit, DEFAULT_LIMIT);
  const limit = Math.min(requestedLimit, MAX_LIMIT);
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}

export function buildPaginationMeta(total: number, page: number, limit: number) {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    hasNextPage: total > page * limit,
    hasPreviousPage: page > 1,
  };
}
