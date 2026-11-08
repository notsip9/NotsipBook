"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  Globe2,
  Loader2,
  MapPin,
  Send,
} from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Job = {
  id: string;
  title: string;
  slug: string;
  description: string;
  department: string;
  requiredSkills: string[];
  optionalSkills: string[];
  experienceLevel: string | null;
  workArrangement: string;
  eligibleCountries: string[];
  payModel: string;
  compensationDetails: string | null;
  revenueSharePercentage: number | null;
  currency: string | null;
  kpiTargets: string[];
  employmentType: string;
  jobDuration: string | null;
  applicationRequirements: string[];
  applicationDeadline: string | null;
  status: string;
};

type JobsResponse = { jobs: Job[] };

const emptyForm = {
  applicantName: "",
  applicantEmail: "",
  country: "",
  skills: "",
  experienceSummary: "",
  portfolioUrl: "",
  linkedinUrl: "",
  resumeUrl: "",
  voiceNoteUrl: "",
  preferredLanguages: "",
};

export default function CareersPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    apiFetch<JobsResponse>("/careers/jobs", {}, { retryOnUnauthorized: false })
      .then((payload) => {
        if (!cancelled) {
          setJobs(payload.jobs ?? []);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "We could not load open roles right now. Please try again shortly.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const departments = useMemo(
    () => [...new Set(jobs.map((job) => job.department))].sort(),
    [jobs],
  );
  const [department, setDepartment] = useState<string>("All");

  const visibleJobs = useMemo(
    () =>
      department === "All"
        ? jobs
        : jobs.filter((job) => job.department === department),
    [department, jobs],
  );

  function openApplication(job: Job) {
    setSelectedJob(job);
    setForm(emptyForm);
    setSubmitted(false);
    setFormError(null);
  }

  async function submitApplication(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedJob) return;

    setSubmitting(true);
    setFormError(null);

    try {
      await apiFetch(
        `/careers/jobs/${selectedJob.slug}/applications`,
        {
          method: "POST",
          body: {
            applicantName: form.applicantName,
            applicantEmail: form.applicantEmail,
            country: form.country || undefined,
            skills: form.skills
              .split(",")
              .map((skill) => skill.trim())
              .filter(Boolean),
            experienceSummary: form.experienceSummary,
            portfolioUrl: form.portfolioUrl || undefined,
            linkedinUrl: form.linkedinUrl || undefined,
            resumeUrl: form.resumeUrl || undefined,
            voiceNoteUrl: form.voiceNoteUrl || undefined,
            preferredLanguages: form.preferredLanguages
              .split(",")
              .map((language) => language.trim())
              .filter(Boolean),
          },
        },
        { retryOnUnauthorized: false },
      );

      setSubmitted(true);
      setForm(emptyForm);
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : "We could not submit your application. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="border-b border-border/60 bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
              N
            </span>
            NotsipBook
          </Link>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/">
                <ArrowLeft className="mr-1 size-4" /> Back to app
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
        <section className="max-w-3xl">
          <Badge variant="secondary" className="mb-4">
            <Globe2 className="mr-1 size-3.5" /> Worldwide · Remote-first
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">
            Build NotsipBook with us.
          </h1>
          <p className="mt-4 text-base leading-7 text-muted-foreground sm:text-lg">
            We are building a social platform and wallet for real communities,
            starting in Rwanda and growing globally. Skills matter more than
            degrees, and no applicant ever pays to apply.
          </p>
          <div className="mt-5 flex flex-wrap gap-2 text-sm text-muted-foreground">
            <span className="rounded-full border px-3 py-1">Revenue-share first</span>
            <span className="rounded-full border px-3 py-1">Written agreements</span>
            <span className="rounded-full border px-3 py-1">No guaranteed earnings</span>
            <span className="rounded-full border px-3 py-1">Remote collaboration</span>
          </div>
        </section>

        <section className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Open roles</h2>
            {departments.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {["All", ...departments].map((item) => (
                  <Button
                    key={item}
                    type="button"
                    size="sm"
                    variant={department === item ? "default" : "outline"}
                    onClick={() => setDepartment(item)}
                  >
                    {item}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>

          {loading ? (
            <div className="mt-8 flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading open roles…
            </div>
          ) : error ? (
            <Card className="mt-6 border-destructive/40">
              <CardContent className="py-6 text-sm text-destructive">{error}</CardContent>
            </Card>
          ) : visibleJobs.length === 0 ? (
            <Card className="mt-6">
              <CardContent className="py-8 text-center text-muted-foreground">
                No published roles right now. Check back soon.
              </CardContent>
            </Card>
          ) : (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {visibleJobs.map((job) => (
                <Card key={job.id} className="flex flex-col">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <CardTitle className="text-lg">{job.title}</CardTitle>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Briefcase className="size-3.5" /> {job.department}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3.5" /> {job.workArrangement}
                          </span>
                        </div>
                      </div>
                      <Badge variant="outline">{job.employmentType}</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-4">
                    <p className="text-sm leading-6 text-muted-foreground">
                      {job.description}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {job.requiredSkills.slice(0, 6).map((skill) => (
                        <Badge key={skill} variant="secondary" className="font-normal">
                          {skill}
                        </Badge>
                      ))}
                    </div>
                    <div className="mt-auto space-y-3">
                      <p className="text-xs leading-5 text-muted-foreground">
                        <span className="font-medium text-foreground">Pay: </span>
                        {job.payModel}
                      </p>
                      <Button className="w-full" onClick={() => openApplication(job)}>
                        Apply for this role
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>

        <section className="mt-12 grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Apply from anywhere</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              We review applications from every country, subject to applicable
              employment and payment regulations.
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Clear pay terms</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Revenue share applies only to net collected revenue. Attribution,
              expenses, timing, and termination are written down before work begins.
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">No application fees</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              NotsipBook never asks applicants to pay for consideration, training,
              or equipment.
            </CardContent>
          </Card>
        </section>

        {selectedJob ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
            <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-background p-5 shadow-xl sm:rounded-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Application
                  </p>
                  <h3 className="text-xl font-semibold">{selectedJob.title}</h3>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedJob(null)}
                  aria-label="Close application form"
                >
                  Close
                </Button>
              </div>

              {submitted ? (
                <div className="mt-8 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-6 text-center">
                  <CheckCircle2 className="mx-auto size-10 text-emerald-600" />
                  <h4 className="mt-3 text-lg font-semibold">Application received</h4>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Thank you. We review applications in the order they arrive and
                    will contact you using the email you provided.
                  </p>
                  <Button className="mt-5" onClick={() => setSelectedJob(null)}>
                    Done
                  </Button>
                </div>
              ) : (
                <form className="mt-5 space-y-4" onSubmit={submitApplication}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="applicantName">Full name</Label>
                      <Input
                        id="applicantName"
                        required
                        minLength={2}
                        maxLength={120}
                        value={form.applicantName}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            applicantName: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="applicantEmail">Email</Label>
                      <Input
                        id="applicantEmail"
                        type="email"
                        required
                        value={form.applicantEmail}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            applicantEmail: event.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="country">Country</Label>
                      <Input
                        id="country"
                        placeholder="Rwanda"
                        value={form.country}
                        onChange={(event) =>
                          setForm((current) => ({ ...current, country: event.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="skills">Skills (comma separated)</Label>
                      <Input
                        id="skills"
                        placeholder="React, Node.js, PostgreSQL"
                        value={form.skills}
                        onChange={(event) =>
                          setForm((current) => ({ ...current, skills: event.target.value }))
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="experienceSummary">Experience summary</Label>
                    <Textarea
                      id="experienceSummary"
                      required
                      minLength={20}
                      maxLength={5000}
                      rows={5}
                      placeholder="Tell us what you have built, shipped, sold, or supported. Links to evidence are welcome."
                      value={form.experienceSummary}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          experienceSummary: event.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="portfolioUrl">Portfolio URL</Label>
                      <Input
                        id="portfolioUrl"
                        placeholder="https://…"
                        value={form.portfolioUrl}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            portfolioUrl: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="linkedinUrl">LinkedIn URL</Label>
                      <Input
                        id="linkedinUrl"
                        placeholder="https://…"
                        value={form.linkedinUrl}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            linkedinUrl: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="resumeUrl">Resume URL</Label>
                      <Input
                        id="resumeUrl"
                        placeholder="https://…"
                        value={form.resumeUrl}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            resumeUrl: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="voiceNoteUrl">Voice note URL</Label>
                      <Input
                        id="voiceNoteUrl"
                        placeholder="https://…"
                        value={form.voiceNoteUrl}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            voiceNoteUrl: event.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="preferredLanguages">Languages (comma separated)</Label>
                    <Input
                      id="preferredLanguages"
                      placeholder="English, Kinyarwanda, French"
                      value={form.preferredLanguages}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          preferredLanguages: event.target.value,
                        }))
                      }
                    />
                  </div>

                  {formError ? (
                    <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                      {formError}
                    </p>
                  ) : null}

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <p className="text-xs text-muted-foreground">
                      No application fee. We never ask for payment.
                    </p>
                    <Button type="submit" disabled={submitting}>
                      {submitting ? (
                        <>
                          <Loader2 className="mr-2 size-4 animate-spin" /> Sending…
                        </>
                      ) : (
                        <>
                          <Send className="mr-2 size-4" /> Submit application
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
