"use client";

import { useSearchParams } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const searchParams = useSearchParams();
  return <AuthForm mode={mode} nextPath={searchParams.get("next") ?? undefined} />;
}
