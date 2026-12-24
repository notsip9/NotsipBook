"use client";

import { useSearchParams } from "next/navigation";
import { AuthNexus } from "@/components/auth/auth-nexus";

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const searchParams = useSearchParams();
  return <AuthNexus mode={mode} nextPath={searchParams.get("next") ?? undefined} />;
}
