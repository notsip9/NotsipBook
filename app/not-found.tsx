import type { Metadata } from "next";
import { PublicUnavailable } from "@/components/public/public-unavailable";

export const metadata: Metadata = {
  title: "Page unavailable | NotsipBook",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return <PublicUnavailable kind="page" />;
}
