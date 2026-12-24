"use client";

import { useSearchParams } from "next/navigation";
import { AuthNexus } from "@/components/auth/auth-nexus";
import { NEXUS_STATIONS } from "@/components/auth/nexus-config";

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const searchParams = useSearchParams();
  const zoneParam = Number.parseInt(searchParams.get("zone") ?? "", 10);
  const zone = Number.isFinite(zoneParam) ? zoneParam - 1 : 0;
  const initialStation = Math.max(0, Math.min(NEXUS_STATIONS.length - 1, Number.isFinite(zone) ? zone : 0));
  return (
    <AuthNexus
      mode={mode}
      nextPath={searchParams.get("next") ?? undefined}
      initialStation={initialStation}
      initialLighting={searchParams.get("lighting") === "day" ? "day" : "night"}
    />
  );
}