import { Suspense } from "react";
import { AuthPage } from "@/components/auth/auth-page";

export const dynamic = "force-static";

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <AuthPage mode="register" />
    </Suspense>
  );
}
