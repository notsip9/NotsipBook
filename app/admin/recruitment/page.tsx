"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, RefreshCw, Users } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type ApplicationStatus =
  | "pending"
  | "reviewed"
  | "shortlisted"
  | "trial"
  | "hired"
  | "rejected";

type Application = {
  id: string;
  applicantName: string;
  applicantEmail: string;
  country: string | null;
  skills: string[];
  experienceSummary: string | null;
  portfolioUrl: string | null;
  linkedinUrl: string | null;
  resumeUrl: string | null;
  voiceNoteUrl: string | null;
  preferredLanguages: string[];
  status: ApplicationStatus;
  reviewerNotes: string | null;
  createdAt: string;
  job?: { title: string; slug: string };
};

type ApplicationsResponse = {
  applications: Application[];
  pagination: { page: number; total: number; totalPages: number };
};

const transitions: Record<ApplicationStatus, ApplicationStatus[]> = {
  pending: ["reviewed", "rejected"],
  reviewed: ["shortlisted", "rejected"],
  shortlisted: ["trial", "rejected"],
  trial: ["hired", "rejected"],
  hired: [],
  rejected: [],
};

const statusStyles: Record<ApplicationStatus, string> = {
  pending: "bg-amber-500/10 text-amber-700 border-amber-500/30",
  reviewed: "bg-sky-500/10 text-sky-700 border-sky-500/30",
  shortlisted: "bg-indigo-500/10 text-indigo-700 border-indigo-500/30",
  trial: "bg-violet-500/10 text-violet-700 border-violet-500/30",
  hired: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30",
  rejected: "bg-rose-500/10 text-rose-700 border-rose-500/30",
};

export default function RecruitmentAdminPage() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ApplicationStatus | "all">("all");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const query = filter === "all" ? "" : `?status=${filter}`;
      const payload = await apiFetch<ApplicationsResponse>(
        `/operations/recruitment/applications${query}`,
      );
      setApplications(payload.applications ?? []);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setError(
          err.status === 401
            ? "Sign in with an operations account to review applications."
            : "This account does not have recruitment review permission.",
        );
      } else {
        setError(err instanceof Error ? err.message : "Could not load applications.");
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const base: Record<string, number> = {};
    for (const application of applications) {
      base[application.status] = (base[application.status] ?? 0) + 1;
    }
    return base;
  }, [applications]);

  async function updateStatus(application: Application, status: ApplicationStatus) {
    setSavingId(application.id);
    try {
      const payload = await apiFetch<{ application: Application }>(
        `/operations/recruitment/applications/${application.id}`,
        {
          method: "PATCH",
          body: {
            status,
            ...(notes[application.id] !== undefined
              ? { reviewerNotes: notes[application.id] }
              : {}),
          },
        },
      );

      setApplications((current) =>
        current.map((item) => (item.id === application.id ? payload.application : item)),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the application.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="border-b border-border/60">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2 font-semibold">
            <Users className="size-5" /> Recruitment
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/admin">
                <ArrowLeft className="mr-1 size-4" /> Operations
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="mr-1 size-4" /> Refresh
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Applications</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Pipeline: pending → reviewed → shortlisted → trial → hired / rejected.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["all", "pending", "reviewed", "shortlisted", "trial", "hired", "rejected"] as const).map(
              (item) => (
                <Button
                  key={item}
                  size="sm"
                  variant={filter === item ? "default" : "outline"}
                  onClick={() => setFilter(item)}
                >
                  {item === "all" ? "All" : item}
                  {item !== "all" && counts[item] ? ` (${counts[item]})` : ""}
                </Button>
              ),
            )}
          </div>
        </div>

        {loading ? (
          <div className="mt-8 flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading applications…
          </div>
        ) : error ? (
          <Card className="mt-6 border-destructive/40">
            <CardContent className="py-6 text-sm text-destructive">{error}</CardContent>
          </Card>
        ) : applications.length === 0 ? (
          <Card className="mt-6">
            <CardContent className="py-8 text-center text-muted-foreground">
              No applications in this view yet.
            </CardContent>
          </Card>
        ) : (
          <div className="mt-6 space-y-4">
            {applications.map((application) => {
              const allowed = transitions[application.status] ?? [];
              return (
                <Card key={application.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle className="text-lg">{application.applicantName}</CardTitle>
                        <p className="text-sm text-muted-foreground">
                          {application.job?.title ?? "Unknown role"} · {application.applicantEmail}
                        </p>
                      </div>
                      <Badge variant="outline" className={statusStyles[application.status]}>
                        {application.status}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 text-sm md:grid-cols-2">
                      <p>
                        <span className="font-medium">Country:</span>{" "}
                        {application.country || "Not provided"}
                      </p>
                      <p>
                        <span className="font-medium">Languages:</span>{" "}
                        {application.preferredLanguages.join(", ") || "Not provided"}
                      </p>
                      <p className="md:col-span-2">
                        <span className="font-medium">Skills:</span>{" "}
                        {application.skills.join(", ") || "Not provided"}
                      </p>
                      <p className="md:col-span-2 whitespace-pre-wrap text-muted-foreground">
                        {application.experienceSummary || "No summary provided."}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-3 text-sm">
                      {[
                        ["Portfolio", application.portfolioUrl],
                        ["LinkedIn", application.linkedinUrl],
                        ["Resume", application.resumeUrl],
                        ["Voice note", application.voiceNoteUrl],
                      ]
                        .filter(([, url]) => Boolean(url))
                        .map(([label, url]) => (
                          <a
                            key={String(label)}
                            href={String(url)}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary underline-offset-4 hover:underline"
                          >
                            {label}
                          </a>
                        ))}
                    </div>

                    <div className="grid gap-3 md:grid-cols-[1fr_220px]">
                      <div className="space-y-2">
                        <Label htmlFor={`notes-${application.id}`}>Reviewer notes</Label>
                        <Textarea
                          id={`notes-${application.id}`}
                          rows={2}
                          defaultValue={application.reviewerNotes ?? ""}
                          onChange={(event) =>
                            setNotes((current) => ({
                              ...current,
                              [application.id]: event.target.value,
                            }))
                          }
                          placeholder="Notes visible only to the hiring team"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Move to</Label>
                        <Select
                          disabled={allowed.length === 0 || savingId === application.id}
                          onValueChange={(value) =>
                            void updateStatus(application, value as ApplicationStatus)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Choose next stage" />
                          </SelectTrigger>
                          <SelectContent>
                            {allowed.map((status) => (
                              <SelectItem key={status} value={status}>
                                {status}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          {allowed.length === 0
                            ? "This application is in a terminal stage."
                            : "Status changes are audit-logged."}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
