"use client";

import { useState } from "react";
import { Download, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePwa } from "@/components/providers/pwa-provider";

export function InstallBanner() {
  const { installAvailable, installed, promptInstall, secureContext } = usePwa();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || installed) {
    return null;
  }

  if (!secureContext) {
    return (
      <div className="border-b border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm">
        <div className="mx-auto flex max-w-4xl items-start justify-between gap-3">
          <div className="flex items-start gap-3 text-amber-950 dark:text-amber-100">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-medium">Use the secure HTTPS runtime</div>
              <div className="text-amber-900/80 dark:text-amber-100/80">
                Open NotsipBook through its trusted HTTPS LAN URL for secure login cookies, calls, voice notes, and PWA installability.
              </div>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => setDismissed(true)}>
            <X className="h-4 w-4" />
            <span className="sr-only">Dismiss HTTPS notice</span>
          </Button>
        </div>
      </div>
    );
  }

  if (!installAvailable) {
    return null;
  }

  async function handleInstall() {
    const outcome = await promptInstall();
    if (outcome === "dismissed") {
      toast("App installation was dismissed.");
    }
  }

  return (
    <div className="border-b bg-muted/60 px-4 py-3 text-sm">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
        <div>
          <div className="font-medium">Install NotsipBook</div>
          <div className="text-muted-foreground">
            Add NotsipBook to this device for a standalone app shell, faster reloads, and badge support where available.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setDismissed(true)}>
            <X className="h-4 w-4" />
            <span className="sr-only">Dismiss install banner</span>
          </Button>
          <Button className="gap-2" onClick={() => void handleInstall()}>
            <Download className="h-4 w-4" />
            Install
          </Button>
        </div>
      </div>
    </div>
  );
}
