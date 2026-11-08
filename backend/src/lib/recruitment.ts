export const JOB_STATUSES = ["draft", "published", "paused", "closed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const APPLICATION_STATUSES = [
  "pending",
  "reviewed",
  "shortlisted",
  "trial",
  "hired",
  "rejected",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const applicationTransitions: Record<
  ApplicationStatus,
  readonly ApplicationStatus[]
> = {
  pending: ["reviewed", "rejected"],
  reviewed: ["shortlisted", "rejected"],
  shortlisted: ["trial", "rejected"],
  trial: ["hired", "rejected"],
  hired: [],
  rejected: [],
};

export function canTransitionApplication(from: string, to: string) {
  if (!APPLICATION_STATUSES.includes(from as ApplicationStatus)) {
    return false;
  }

  if (!APPLICATION_STATUSES.includes(to as ApplicationStatus)) {
    return false;
  }

  return applicationTransitions[from as ApplicationStatus].includes(to as ApplicationStatus);
}
