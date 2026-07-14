import { z } from "zod";

export const relativeOrAbsoluteUrlSchema = z
  .string()
  .min(1)
  .refine((value) => value.startsWith("/") || /^https?:\/\//.test(value), {
    message: "Invalid url",
  });
