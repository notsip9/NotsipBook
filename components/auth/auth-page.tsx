"use client";

import { useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { AuthNexus } from "@/components/auth/auth-nexus";
import { NEXUS_STATIONS } from "@/components/auth/nexus-config";

const emptySubscribe = () => () => {};

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const searchParams = useSearchParams();
  // Query params are empty during static prerendering (and static export), so the
  // scene may only read them after mount. Until then we render a boot screen that
  // matches the prerendered HTML; this keeps hydration agreement for deep links
  // such as ?zone=3 or ?lighting=day and then starts on the requested room.
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  if (!hydrated) {
    return <AuthNexusBoot />;
  }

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

function AuthNexusBoot() {
  return (
    <div className="nexus-boot" role="status" aria-live="polite">
      <div className="nexus-boot-mark">
        <span className="nexus-mark">N</span>
      </div>
      <div className="nexus-boot-name">NotsipBook</div>
      <div className="nexus-boot-sub">Nexus access</div>
      <div className="nexus-boot-bar" aria-hidden="true">
        <span />
      </div>
      <span className="sr-only">Preparing the NotsipBook Nexus walkthrough…</span>
    </div>
  );
}
