"use client";

import {
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Headphones,
  Loader2,
  MessageSquareText,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";
import { appendMediaAccessToken } from "@/lib/api/media-access";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import type {
  MediaReviewItem,
  OperationsAccess,
  PaginationMeta,
  SupportTicket,
  UserReport,
  VerificationApplication,
} from "./operations-types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PanelHeader,
  RefreshButton,
  StatusBadge,
  formatDateTime,
  titleCase,
} from "./operations-ui";
import { useOperationsResource } from "./use-operations-resource";

export function VerificationReviewPanel() {
  const [status, setStatus] = useState("PENDING");
  const resource = useOperationsResource<{
    items: VerificationApplication[];
    meta: PaginationMeta;
  }>(
    `/verification/applications?status=${encodeURIComponent(status)}&limit=50`,
    "Unable to load verification applications.",
  );
  const [reviewing, setReviewing] = useState<VerificationApplication | null>(null);

  return (
    <section className="space-y-5">
      <PanelHeader
        title="Verification management"
        description="Review medical professionals, students, institutions, and health workers against submitted evidence."
        action={<RefreshButton loading={resource.loading} onClick={() => void resource.reload()} />}
      />
      <Select value={status} onValueChange={setStatus}>
        <SelectTrigger className="w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="PENDING">Pending</SelectItem>
          <SelectItem value="NEEDS_MORE_INFO">Needs more information</SelectItem>
          <SelectItem value="APPROVED">Approved</SelectItem>
          <SelectItem value="REJECTED">Rejected</SelectItem>
          <SelectItem value="REVOKED">Revoked</SelectItem>
        </SelectContent>
      </Select>

      {resource.loading && !resource.data ? (
        <LoadingState label="Loading verification queue" />
      ) : resource.error ? (
        <ErrorState message={resource.error} onRetry={() => void resource.reload()} />
      ) : !resource.data?.items.length ? (
        <EmptyState title="No applications in this queue" description="Choose another status or refresh the queue." />
      ) : (
        <div className="border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Applicant</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Credential</TableHead>
                <TableHead>Documents</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {resource.data.items.map((application) => (
                <TableRow key={application.id}>
                  <TableCell>
                    <div className="font-medium">
                      @{application.user?.username ?? application.fullName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {application.user?.email ?? application.countryCode}
                    </div>
                  </TableCell>
                  <TableCell>{titleCase(application.applicantType)}</TableCell>
                  <TableCell>
                    <div className="max-w-64 truncate">
                      {application.profession ||
                        application.programName ||
                        application.institutionName ||
                        "Not specified"}
                    </div>
                    {application.licenseNumber ? (
                      <div className="text-xs text-muted-foreground">
                        {application.licenseNumber}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>{application.documents.length}</TableCell>
                  <TableCell>
                    <StatusBadge value={application.status} />
                  </TableCell>
                  <TableCell>{formatDateTime(application.submittedAt)}</TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setReviewing(application)}
                    >
                      <FileCheck2 className="h-4 w-4" />
                      Review
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <VerificationReviewDialog
        application={reviewing}
        onOpenChange={(open) => {
          if (!open) {
            setReviewing(null);
          }
        }}
        onComplete={() => void resource.reload()}
      />
    </section>
  );
}

function VerificationReviewDialog({
  application,
  onOpenChange,
  onComplete,
}: {
  application: VerificationApplication | null;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [decision, setDecision] = useState<"APPROVED" | "REJECTED" | "NEEDS_MORE_INFO" | "REVOKED">(
    "APPROVED",
  );
  const [credentialSummary, setCredentialSummary] = useState("");
  const [reviewerNote, setReviewerNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!application) {
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/verification/applications/${application.id}/review`, {
        method: "POST",
        body: {
          status: decision,
          reviewerNote: reviewerNote.trim() || undefined,
          verifiedCredentialSummary:
            decision === "APPROVED" ? credentialSummary.trim() || undefined : undefined,
        },
      });
      toast.success(`Verification application marked ${titleCase(decision).toLowerCase()}.`);
      setReviewerNote("");
      setCredentialSummary("");
      onOpenChange(false);
      onComplete();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The verification review could not be saved."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(application)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Review verification application</DialogTitle>
          <DialogDescription>
            Evaluate the submitted identity and professional evidence before recording a decision.
          </DialogDescription>
        </DialogHeader>
        {application ? (
          <form className="space-y-5" onSubmit={submit}>
            <div className="grid gap-3 border-y py-4 text-sm sm:grid-cols-2">
              <Detail label="Applicant" value={application.fullName} />
              <Detail label="Type" value={titleCase(application.applicantType)} />
              <Detail label="Country" value={application.countryCode} />
              <Detail label="Profession" value={application.profession} />
              <Detail label="License" value={application.licenseNumber} />
              <Detail label="Licensing authority" value={application.licensingAuthority} />
              <Detail label="Institution" value={application.institutionName} />
              <Detail label="Program" value={application.programName} />
            </div>
            {application.applicantNote ? (
              <div className="bg-muted/40 p-4 text-sm leading-6">{application.applicantNote}</div>
            ) : null}
            <div>
              <div className="mb-2 text-sm font-medium">Submitted documents</div>
              <div className="flex flex-wrap gap-2">
                {application.documents.map((document) => (
                  <Button
                    key={document.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      window.open(appendMediaAccessToken(document.url), "_blank", "noopener,noreferrer")
                    }
                  >
                    <ExternalLink className="h-4 w-4" />
                    {document.label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Decision</Label>
                <Select value={decision} onValueChange={(value) => setDecision(value as typeof decision)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="APPROVED">Approve</SelectItem>
                    <SelectItem value="NEEDS_MORE_INFO">Needs more information</SelectItem>
                    <SelectItem value="REJECTED">Reject</SelectItem>
                    <SelectItem value="REVOKED">Revoke</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {decision === "APPROVED" ? (
                <div className="space-y-2">
                  <Label htmlFor="credential-summary">Credential summary</Label>
                  <Input
                    id="credential-summary"
                    value={credentialSummary}
                    onChange={(event) => setCredentialSummary(event.target.value)}
                    placeholder="Optional public credential summary"
                  />
                </div>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="verification-note">Reviewer note</Label>
              <Textarea
                id="verification-note"
                value={reviewerNote}
                onChange={(event) => setReviewerNote(event.target.value)}
                placeholder="Explain the decision or requested information"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}
                Save decision
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <div className="text-xs font-medium uppercase text-muted-foreground">{label}</div>
      <div className="mt-1">{value || "Not provided"}</div>
    </div>
  );
}

export function ModerationPanel() {
  const reports = useOperationsResource<{ items: UserReport[]; meta: PaginationMeta }>(
    "/operations/reports?limit=100",
    "Unable to load user reports.",
  );
  const media = useOperationsResource<{ items: MediaReviewItem[]; meta: PaginationMeta }>(
    "/operations/media-review?limit=100",
    "Unable to load media review records.",
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  async function updateReport(id: string, status: UserReport["status"]) {
    setBusyId(id);
    try {
      await apiFetch(`/operations/reports/${id}`, {
        method: "PATCH",
        body: { status },
      });
      toast.success("Report status updated.");
      await reports.reload();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The report could not be updated."));
    } finally {
      setBusyId(null);
    }
  }

  async function updateMedia(id: string, status: MediaReviewItem["moderationStatus"]) {
    setBusyId(id);
    try {
      await apiFetch(`/operations/media-review/${id}`, {
        method: "PATCH",
        body: { status },
      });
      toast.success("Media review status updated.");
      await media.reload();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The media review could not be updated."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-5">
      <PanelHeader
        title="Content moderation"
        description="Review user reports and media records without exposing internal storage details."
      />
      <Tabs defaultValue="reports">
        <TabsList>
          <TabsTrigger value="reports">
            <ShieldAlert className="h-4 w-4" />
            Reports
          </TabsTrigger>
          <TabsTrigger value="media">
            <FileCheck2 className="h-4 w-4" />
            Media
          </TabsTrigger>
        </TabsList>
        <TabsContent value="reports" className="pt-3">
          {reports.loading && !reports.data ? (
            <LoadingState label="Loading reports" />
          ) : reports.error ? (
            <ErrorState message={reports.error} onRetry={() => void reports.reload()} />
          ) : !reports.data?.items.length ? (
            <EmptyState title="No user reports" description="Submitted reports will appear here." />
          ) : (
            <div className="space-y-3">
              {reports.data.items.map((report) => (
                <div key={report.id} className="grid gap-4 border p-4 lg:grid-cols-[1fr_auto]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">@{report.reported.username}</span>
                      <StatusBadge value={report.status} />
                    </div>
                    <div className="mt-2 text-sm font-medium">{report.reason}</div>
                    {report.details ? (
                      <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                        {report.details}
                      </p>
                    ) : null}
                    <div className="mt-2 text-xs text-muted-foreground">
                      Reported by @{report.reporter.username} · {formatDateTime(report.createdAt)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-start gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === report.id}
                      onClick={() => void updateReport(report.id, "REVIEWED")}
                    >
                      Review
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === report.id}
                      onClick={() => void updateReport(report.id, "RESOLVED")}
                    >
                      Resolve
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === report.id}
                      onClick={() => void updateReport(report.id, "DISMISSED")}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="media" className="pt-3">
          {media.loading && !media.data ? (
            <LoadingState label="Loading media review" />
          ) : media.error ? (
            <ErrorState message={media.error} onRetry={() => void media.reload()} />
          ) : !media.data?.items.length ? (
            <EmptyState title="No media records" description="Uploaded media will appear in the review inventory." />
          ) : (
            <div className="border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Owner</TableHead>
                    <TableHead>Purpose</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Processing</TableHead>
                    <TableHead>Moderation</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {media.data.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>@{item.owner.username}</TableCell>
                      <TableCell>{titleCase(item.purpose)}</TableCell>
                      <TableCell>{item.mimeType}</TableCell>
                      <TableCell>
                        <StatusBadge value={item.processingStatus} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge value={item.moderationStatus} />
                      </TableCell>
                      <TableCell>{formatDateTime(item.createdAt)}</TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            title="Approve media"
                            disabled={busyId === item.id}
                            onClick={() => void updateMedia(item.id, "APPROVED")}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span className="sr-only">Approve media</span>
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            title="Flag media"
                            disabled={busyId === item.id}
                            onClick={() => void updateMedia(item.id, "FLAGGED")}
                          >
                            <ShieldAlert className="h-4 w-4" />
                            <span className="sr-only">Flag media</span>
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            title="Reject media"
                            disabled={busyId === item.id}
                            onClick={() => void updateMedia(item.id, "REJECTED")}
                          >
                            <XCircle className="h-4 w-4" />
                            <span className="sr-only">Reject media</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}

export function SupportPanel({ access }: { access: OperationsAccess }) {
  const resource = useOperationsResource<{ items: SupportTicket[]; meta: PaginationMeta }>(
    "/operations/support?limit=100",
    "Unable to load support tickets.",
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(
    () => resource.data?.items.find((ticket) => ticket.id === selectedId) ?? null,
    [resource.data?.items, selectedId],
  );
  const [createOpen, setCreateOpen] = useState(false);
  const isAgent = access.role === "AGENT";

  return (
    <section className="space-y-5">
      <PanelHeader
        title="Support"
        description={
          isAgent
            ? "Contact the operations team and follow the status of your requests."
            : "Manage customer and agent support conversations, priorities, assignments, and resolution."
        }
        action={
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New ticket
          </Button>
        }
      />

      {resource.loading && !resource.data ? (
        <LoadingState label="Loading support tickets" />
      ) : resource.error ? (
        <ErrorState message={resource.error} onRetry={() => void resource.reload()} />
      ) : !resource.data?.items.length ? (
        <EmptyState title="No support tickets" description="Create a ticket when operational assistance is needed." />
      ) : (
        <div className="grid min-h-[34rem] border lg:grid-cols-[22rem_minmax(0,1fr)]">
          <ScrollArea className="h-56 border-b lg:h-[34rem] lg:border-b-0 lg:border-r">
            <div className="divide-y">
              {resource.data.items.map((ticket) => (
                <button
                  key={ticket.id}
                  type="button"
                  className={`w-full p-4 text-left hover:bg-muted/50 ${
                    ticket.id === selectedId ? "bg-muted" : ""
                  }`}
                  onClick={() => setSelectedId(ticket.id)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs">{ticket.reference}</span>
                    <StatusBadge value={ticket.priority} />
                  </div>
                  <div className="mt-2 line-clamp-1 font-medium">{ticket.subject}</div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{ticket.createdBy.username}</span>
                    <span>{formatDateTime(ticket.updatedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          </ScrollArea>
          {selected ? (
            <TicketConversation
              key={selected.id}
              ticket={selected}
              isAgent={isAgent}
              onUpdated={() => void resource.reload()}
            />
          ) : (
            <div className="flex h-56 items-center justify-center p-8 text-sm text-muted-foreground lg:h-[34rem]">
              Select a ticket to view the conversation.
            </div>
          )}
        </div>
      )}

      <CreateTicketDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onComplete={() => void resource.reload()}
      />
    </section>
  );
}

function TicketConversation({
  ticket,
  isAgent,
  onUpdated,
}: {
  ticket: SupportTicket;
  isAgent: boolean;
  onUpdated: () => void;
}) {
  const [message, setMessage] = useState("");
  const [internal, setInternal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState(ticket.status);

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch(`/operations/support/${ticket.id}/messages`, {
        method: "POST",
        body: { body: message, internal: isAgent ? false : internal },
      });
      setMessage("");
      setInternal(false);
      toast.success("Reply sent.");
      onUpdated();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The reply could not be sent."));
    } finally {
      setSubmitting(false);
    }
  }

  async function updateStatus(nextStatus: SupportTicket["status"]) {
    setStatus(nextStatus);
    try {
      await apiFetch(`/operations/support/${ticket.id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      toast.success("Ticket status updated.");
      onUpdated();
    } catch (requestError) {
      setStatus(ticket.status);
      toast.error(getUserFacingErrorMessage(requestError, "The ticket status could not be updated."));
    }
  }

  return (
    <div className="flex h-[34rem] min-w-0 flex-col">
      <div className="border-b p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-semibold">{ticket.subject}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {ticket.reference} · {titleCase(ticket.category)} · {formatDateTime(ticket.createdAt)}
            </div>
          </div>
          {isAgent ? (
            <StatusBadge value={ticket.status} />
          ) : (
            <Select value={status} onValueChange={(value) => void updateStatus(value as SupportTicket["status"])}>
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="OPEN">Open</SelectItem>
                <SelectItem value="IN_PROGRESS">In progress</SelectItem>
                <SelectItem value="WAITING_CUSTOMER">Waiting for customer</SelectItem>
                <SelectItem value="RESOLVED">Resolved</SelectItem>
                <SelectItem value="CLOSED">Closed</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{ticket.description}</p>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-3 p-4">
          {ticket.messages.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              No replies yet.
            </div>
          ) : (
            ticket.messages
              .filter((entry) => !isAgent || !entry.internal)
              .map((entry) => (
                <div
                  key={entry.id}
                  className={`max-w-[85%] border p-3 ${
                    entry.internal ? "border-amber-400/50 bg-amber-500/5" : "bg-muted/30"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">@{entry.author.username}</span>
                    <span>{titleCase(entry.author.role)}</span>
                    {entry.internal ? <span>Internal note</span> : null}
                    <span>{formatDateTime(entry.createdAt)}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{entry.body}</p>
                </div>
              ))
          )}
        </div>
      </ScrollArea>
      <form className="border-t p-4" onSubmit={sendMessage}>
        <Textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Write a reply"
          className="min-h-20"
          required
        />
        <div className="mt-3 flex items-center justify-between gap-3">
          {!isAgent ? (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox checked={internal} onCheckedChange={(checked) => setInternal(Boolean(checked))} />
              Internal note
            </label>
          ) : (
            <span />
          )}
          <Button type="submit" size="sm" disabled={submitting || !message.trim()}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}

function CreateTicketDialog({
  open,
  onOpenChange,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("operations");
  const [priority, setPriority] = useState<SupportTicket["priority"]>("NORMAL");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch("/operations/support", {
        method: "POST",
        body: { subject, description, category, priority },
      });
      toast.success("Support ticket created.");
      setSubject("");
      setDescription("");
      setCategory("operations");
      setPriority("NORMAL");
      onOpenChange(false);
      onComplete();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The support ticket could not be created."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New support ticket</DialogTitle>
          <DialogDescription>
            Record an operational issue or customer support request for follow-up.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor="ticket-subject">Subject</Label>
            <Input
              id="ticket-subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ticket-category">Category</Label>
              <Input
                id="ticket-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Priority</Label>
              <Select value={priority} onValueChange={(value) => setPriority(value as SupportTicket["priority"])}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOW">Low</SelectItem>
                  <SelectItem value="NORMAL">Normal</SelectItem>
                  <SelectItem value="HIGH">High</SelectItem>
                  <SelectItem value="URGENT">Urgent</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ticket-description">Description</Label>
            <Textarea
              id="ticket-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              minLength={3}
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || subject.trim().length < 3 || description.trim().length < 3}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Headphones className="h-4 w-4" />}
              Create ticket
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
