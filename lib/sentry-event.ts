type SentryEvent = {
  user?: {
    id?: string | number;
  };
  request?: {
    cookies?: unknown;
    data?: unknown;
    headers?: Record<string, string>;
  };
};

const sensitiveHeaders = new Set([
  "authorization",
  "cookie",
  "proxy-authorization",
  "set-cookie",
  "x-api-key",
  "x-internal-service-token",
]);

export function scrubSentryEvent<TEvent extends SentryEvent>(event: TEvent): TEvent {
  const headers = Object.fromEntries(
    Object.entries(event.request?.headers ?? {}).filter(([name]) => !sensitiveHeaders.has(name.toLowerCase())),
  );

  return {
    ...event,
    user: event.user?.id ? { id: event.user.id } : undefined,
    request: event.request
      ? {
          ...event.request,
          cookies: undefined,
          data: undefined,
          headers,
        }
      : undefined,
  } as TEvent;
}
