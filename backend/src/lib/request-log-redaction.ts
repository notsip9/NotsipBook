export function redactSensitiveQueryValues(rawUrl: string | undefined) {
  if (!rawUrl) return rawUrl;
  const queryIndex = rawUrl.indexOf("?");
  if (queryIndex < 0) return rawUrl;

  const path = rawUrl.slice(0, queryIndex);
  const rawQuery = rawUrl.slice(queryIndex + 1);
  const params = new URLSearchParams(rawQuery);

  for (const key of new Set(params.keys())) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (/(token|secret|password|authorization|signature|credential|apikey|authcode)/.test(normalizedKey)) {
      params.set(key, "[REDACTED]");
    }
  }

  return `${path}?${params.toString()}`;
}

export function serializeRequestForLogs(request: {
  id?: string;
  method?: string;
  url?: string;
  hostname?: string;
  remoteAddress?: string;
  remotePort?: number;
}) {
  return {
    id: request.id,
    method: request.method,
    url: redactSensitiveQueryValues(request.url),
    hostname: request.hostname,
    remoteAddress: request.remoteAddress,
    remotePort: request.remotePort,
  };
}
