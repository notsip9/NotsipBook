"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { HTMLInputTypeAttribute } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type PromptDialogOptions = {
  title: string;
  description?: string;
  defaultValue?: string;
  placeholder?: string;
  inputType?: HTMLInputTypeAttribute;
  confirmLabel?: string;
  cancelLabel?: string;
};

type ConfirmDialogOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

type InteractionContextValue = {
  prompt: (options: PromptDialogOptions) => Promise<string | null>;
  confirm: (options: ConfirmDialogOptions) => Promise<boolean>;
};

type PromptState = {
  options: PromptDialogOptions;
  value: string;
};

type ConfirmState = {
  options: ConfirmDialogOptions;
};

const InteractionContext = createContext<InteractionContextValue | null>(null);

let promptHandler: ((options: PromptDialogOptions) => Promise<string | null>) | null = null;
let confirmHandler: ((options: ConfirmDialogOptions) => Promise<boolean>) | null = null;

export async function openPromptDialog(options: PromptDialogOptions) {
  if (promptHandler) {
    return promptHandler(options);
  }

  if (typeof window !== "undefined") {
    return window.prompt(options.title, options.defaultValue ?? "") ?? null;
  }

  return null;
}

export async function openConfirmDialog(options: ConfirmDialogOptions) {
  if (confirmHandler) {
    return confirmHandler(options);
  }

  if (typeof window !== "undefined") {
    return window.confirm(options.description ?? options.title);
  }

  return false;
}

export function InteractionProvider({ children }: { children: React.ReactNode }) {
  const promptResolveRef = useRef<((value: string | null) => void) | null>(null);
  const confirmResolveRef = useRef<((value: boolean) => void) | null>(null);
  const [promptState, setPromptState] = useState<PromptState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const closePrompt = useCallback((value: string | null) => {
    promptResolveRef.current?.(value);
    promptResolveRef.current = null;
    setPromptState(null);
  }, []);

  const closeConfirm = useCallback((value: boolean) => {
    confirmResolveRef.current?.(value);
    confirmResolveRef.current = null;
    setConfirmState(null);
  }, []);

  const prompt = useCallback((options: PromptDialogOptions) => {
    promptResolveRef.current?.(null);
    setPromptState({
      options,
      value: options.defaultValue ?? "",
    });

    return new Promise<string | null>((resolve) => {
      promptResolveRef.current = resolve;
    });
  }, []);

  const confirm = useCallback((options: ConfirmDialogOptions) => {
    confirmResolveRef.current?.(false);
    setConfirmState({ options });

    return new Promise<boolean>((resolve) => {
      confirmResolveRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    promptHandler = prompt;
    confirmHandler = confirm;

    return () => {
      if (promptHandler === prompt) {
        promptHandler = null;
      }
      if (confirmHandler === confirm) {
        confirmHandler = null;
      }
      promptResolveRef.current?.(null);
      confirmResolveRef.current?.(false);
    };
  }, [confirm, prompt]);

  const value = useMemo(
    () => ({
      prompt,
      confirm,
    }),
    [confirm, prompt],
  );

  return (
    <InteractionContext.Provider value={value}>
      {children}

      <Dialog
        open={Boolean(promptState)}
        onOpenChange={(open) => {
          if (!open) {
            closePrompt(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{promptState?.options.title}</DialogTitle>
            {promptState?.options.description ? (
              <DialogDescription>{promptState.options.description}</DialogDescription>
            ) : null}
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              closePrompt(promptState?.value ?? "");
            }}
          >
            <Input
              autoFocus
              value={promptState?.value ?? ""}
              placeholder={promptState?.options.placeholder}
              type={promptState?.options.inputType ?? "text"}
              onChange={(event) =>
                setPromptState((current) =>
                  current
                    ? {
                        ...current,
                        value: event.target.value,
                      }
                    : current,
                )
              }
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => closePrompt(null)}>
                {promptState?.options.cancelLabel ?? "Cancel"}
              </Button>
              <Button type="submit">{promptState?.options.confirmLabel ?? "Continue"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(confirmState)}
        onOpenChange={(open) => {
          if (!open) {
            closeConfirm(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmState?.options.title}</AlertDialogTitle>
            {confirmState?.options.description ? (
              <AlertDialogDescription>{confirmState.options.description}</AlertDialogDescription>
            ) : null}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => closeConfirm(false)}>
              {confirmState?.options.cancelLabel ?? "Cancel"}
            </AlertDialogCancel>
            <AlertDialogAction
              className={confirmState?.options.destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
              onClick={() => closeConfirm(true)}
            >
              {confirmState?.options.confirmLabel ?? "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </InteractionContext.Provider>
  );
}

export function useInteraction() {
  const value = useContext(InteractionContext);
  if (!value) {
    throw new Error("useInteraction must be used within InteractionProvider.");
  }

  return value;
}
