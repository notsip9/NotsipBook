"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { RefreshCw, ServerCog } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";

type PlatformRuntime = {
  maintenance: {
    enabled: boolean;
    message: string;
    updatedAt: string | null;
  };
  features: Array<{
    key: string;
    name: string;
    description: string;
    category: string;
    enabled: boolean;
    isCore: boolean;
    updatedAt: string | null;
  }>;
  modules: Array<{
    key: string;
    name: string;
    description: string;
    featureKey: string | null;
    enabled: boolean;
  }>;
};

type PlatformRuntimeContextValue = {
  runtime: PlatformRuntime | null;
  loading: boolean;
  refresh: () => Promise<void>;
  isFeatureEnabled: (key: string) => boolean;
};

const PlatformRuntimeContext = createContext<PlatformRuntimeContextValue | null>(null);
const REFRESH_INTERVAL_MS = 30_000;

export function PlatformRuntimeProvider({ children }: { children: React.ReactNode }) {
  const { user, authenticated } = useAuth();
  const [runtime, setRuntime] = useState<PlatformRuntime | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setRuntime(await apiFetch<PlatformRuntime>("/platform/runtime", {}, { retryOnUnauthorized: false }));
    } catch {
      // Keep the last known state. Network loss is handled by the offline application layer.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), REFRESH_INTERVAL_MS);
    const handleFocus = () => void refresh();
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleFocus);
    };
  }, [refresh]);

  const value = useMemo<PlatformRuntimeContextValue>(
    () => ({
      runtime,
      loading,
      refresh,
      isFeatureEnabled: (key) => runtime?.features.find((feature) => feature.key === key)?.enabled ?? true,
    }),
    [loading, refresh, runtime],
  );

  const administrator = user?.role === "ADMIN" || user?.role === "SUPER_ADMIN";
  const shouldShowMaintenance = Boolean(authenticated && runtime?.maintenance.enabled && !administrator);

  return (
    <PlatformRuntimeContext.Provider value={value}>
      {shouldShowMaintenance ? (
        <div className="flex min-h-[100dvh] items-center justify-center bg-background px-5">
          <div className="w-full max-w-xl border bg-card p-6 text-center sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center bg-amber-500/10 text-amber-600">
              <ServerCog className="h-6 w-6" />
            </div>
            <h1 className="mt-5 text-2xl font-semibold">NotsipBook is under maintenance</h1>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">{runtime?.maintenance.message}</p>
            <Button type="button" variant="outline" className="mt-6" onClick={() => void refresh()} disabled={loading}>
              <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
              Check availability
            </Button>
          </div>
        </div>
      ) : (
        children
      )}
    </PlatformRuntimeContext.Provider>
  );
}

export function usePlatformRuntime() {
  const context = useContext(PlatformRuntimeContext);
  if (!context) {
    throw new Error("usePlatformRuntime must be used within PlatformRuntimeProvider.");
  }
  return context;
}
