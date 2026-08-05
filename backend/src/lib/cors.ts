import { isAllowedOrigin } from "./origins";

export const API_CORS_METHODS = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
] as const;

export const apiCorsOptions = {
  credentials: true,
  methods: [...API_CORS_METHODS],
  origin(
    origin: string | undefined,
    callback: (error: Error | null, allowed: boolean) => void,
  ) {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error("Origin not allowed"), false);
  },
};

export function getMediaUploadCorsRule() {
  return {
    AllowedMethods: ["HEAD", "GET", "PUT"],
    AllowedOrigins: [
      "https://notsipbook.vercel.app",
      "https://localhost",
    ],
    AllowedHeaders: ["*"],
    ExposeHeaders: [
      "etag",
      "x-amz-request-id",
      "x-bz-content-sha1",
    ],
    MaxAgeSeconds: 3600,
  };
}
