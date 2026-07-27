"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { toast } from "sonner";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type InstallOutcome = "accepted" | "dismissed" | "unavailable";

type PwaContextValue = {
  secureContext: boolean;
  installAvailable: boolean;
  installed: boolean;
  serviceWorkerReady: boolean;
  promptInstall: () => Promise<InstallOutcome>;
};

const PwaContext = createContext<PwaContextValue | null>(null);
const shouldEnableServiceWorker = process.env.NEXT_PUBLIC_ENABLE_PWA !== "false";

function readInstalledState() {
  if (typeof window === "undefined") {
    return false;
  }

  const standaloneMedia = window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
  const safariStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone,
  );
  return standaloneMedia || safariStandalone;
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => readInstalledState());
  const [secureContext] = useState(() => {
    if (typeof window === "undefined") {
      return true;
    }

    return window.isSecureContext;
  });
  const [serviceWorkerReady, setServiceWorkerReady] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
      toast.success("NotsipBook was installed on this device.");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let cancelled = false;
    let reloadingForUpdate = false;
    const hadControllerAtRegistration = Boolean(navigator.serviceWorker.controller);

    if (!window.isSecureContext || !shouldEnableServiceWorker) {
      return () => {
        cancelled = true;
      };
    }

    const handleControllerChange = () => {
      if (!hadControllerAtRegistration || reloadingForUpdate) {
        return;
      }

      reloadingForUpdate = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);

    navigator.serviceWorker
      .register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      })
      .then(async (registration) => {
        await registration.update().catch(() => undefined);
        await navigator.serviceWorker.ready;
        if (!cancelled) {
          setServiceWorkerReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setServiceWorkerReady(false);
        }
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<InstallOutcome> => {
    if (!secureContext || installed || !installEvent) {
      return "unavailable";
    }

    await installEvent.prompt();
    const result = await installEvent.userChoice;
    setInstallEvent(null);
    if (result.outcome === "accepted") {
      setInstalled(true);
    }

    return result.outcome;
  }, [installEvent, installed, secureContext]);

  const value = useMemo(
    () => ({
      secureContext,
      installAvailable: secureContext && !installed && Boolean(installEvent),
      installed,
      serviceWorkerReady,
      promptInstall,
    }),
    [installEvent, installed, promptInstall, secureContext, serviceWorkerReady],
  );

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwa() {
  const value = useContext(PwaContext);
  if (!value) {
    throw new Error("usePwa must be used within PwaProvider.");
  }

  return value;
}
