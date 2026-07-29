const configuredBrowserUrl =
  process.env.NEXT_PUBLIC_NOTSIP_BROWSER_URL?.trim() ||
  process.env.NEXT_PUBLIC_PISTON_URL?.trim() ||
  "";

export function isNotsipBrowserConfigured() {
  return Boolean(configuredBrowserUrl);
}

export function buildNotsipBrowserSearchUrl(query: string, browserUrl = configuredBrowserUrl) {
  const normalizedQuery = query.trim();
  const normalizedBrowserUrl = browserUrl.trim();
  if (!normalizedBrowserUrl || !normalizedQuery) {
    return null;
  }

  const searchUrl = new URL(normalizedBrowserUrl);
  if (!searchUrl.pathname || searchUrl.pathname === "/") {
    searchUrl.pathname = "/search";
  } else if (!searchUrl.pathname.endsWith("/search")) {
    searchUrl.pathname = `${searchUrl.pathname.replace(/\/$/, "")}/search`;
  }
  searchUrl.searchParams.set("q", normalizedQuery);
  searchUrl.searchParams.set("source", "notsipbook");
  return searchUrl.toString();
}
