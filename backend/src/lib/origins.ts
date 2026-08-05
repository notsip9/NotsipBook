import { env } from "./env";

const loopbackHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const packagedAppOrigins = new Set([
  "capacitor://localhost",
  "ionic://localhost",
  "http://localhost",
  "https://localhost",
  "https://127.0.0.1",
]);
const hostedAppOrigins = new Set(["https://notsipbook.vercel.app"]);

export function isAllowedOrigin(origin: string | undefined) {
  if (!origin) {
    return true;
  }

  if (packagedAppOrigins.has(origin) || hostedAppOrigins.has(origin)) {
    return true;
  }

  if (env.APP_ORIGINS.includes(origin)) {
    return true;
  }

  if (env.NODE_ENV !== "development") {
    return false;
  }

  try {
    const parsed = new URL(origin);
    return loopbackHosts.has(parsed.hostname);
  } catch {
    return false;
  }
}
