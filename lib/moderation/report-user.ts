"use client";

import { toast } from "sonner";
import { apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { openPromptDialog } from "@/components/providers/interaction-provider";

type PromptAndReportUserInput = {
  userId: string;
  username: string;
  entityLabel?: string;
  contextDetails?: string | null;
};

function mergeDetails(details: string, contextDetails?: string | null) {
  const parts = [details.trim(), contextDetails?.trim()].filter(Boolean);
  return parts.length > 0 ? parts.join("\n\n") : undefined;
}

export async function promptAndReportUser({
  userId,
  username,
  entityLabel = "user",
  contextDetails,
}: PromptAndReportUserInput) {
  const reason = (
    await openPromptDialog({
      title: `Report @${username}`,
      description: "Why are you reporting this account?",
      defaultValue: "spam",
      placeholder: "Reason",
      confirmLabel: "Continue",
    })
  )?.trim();
  if (!reason) {
    return false;
  }

  const detailsPrompt =
    entityLabel === "user"
      ? "Additional details (optional)"
      : `Additional details about this ${entityLabel} (optional)`;
  const details =
    (await openPromptDialog({
      title: "Additional details",
      description: detailsPrompt,
      placeholder: "Context for the moderation team",
      confirmLabel: "Submit report",
    })) ?? "";

  try {
    await apiFetch("/moderation/report", {
      method: "POST",
      body: {
        userId,
        reason,
        details: mergeDetails(details, contextDetails),
      },
    });
    toast.success("Report submitted.");
    return true;
  } catch (error) {
    toast.error(getUserFacingErrorMessage(error, "Unable to submit the report."));
    return false;
  }
}
