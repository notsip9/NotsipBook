"use client";

import {
  Check,
  Code2,
  GitBranch,
  Hammer,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ServerCog,
  Trash2,
  UserPlus,
  UsersRound,
  Wrench,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { openConfirmDialog } from "@/components/providers/interaction-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type {
  OperationsAccess,
  OperationsRole,
  OperationsStaffMember,
  PlatformControlPayload,
  PlatformFeature,
  ReleaseRequest,
} from "./operations-types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PanelHeader,
  RefreshButton,
  StatusBadge,
  formatDateTime,
} from "./operations-ui";
import { useOperationsResource } from "./use-operations-resource";

const ROLE_OPTIONS: Array<{ value: OperationsRole; label: string }> = [
  { value: "EMPLOYEE", label: "Employee" },
  { value: "MODERATOR", label: "Moderator" },
  { value: "ADMIN", label: "Administrator" },
  { value: "SUPER_ADMIN", label: "Super administrator" },
];

const PERMISSION_OPTIONS = [
  ["operations.analytics.view", "View analytics"],
  ["operations.users.view", "View users"],
  ["operations.users.manage", "Manage account status"],
  ["operations.roles.manage", "Assign roles"],
  ["operations.agents.view", "View agents"],
  ["operations.agents.manage", "Manage agents"],
  ["operations.wallet.view", "View wallet operations"],
  ["operations.wallet.cash_in", "Cash in"],
  ["operations.wallet.cash_out", "Cash out"],
  ["operations.wallet.adjust_liquidity", "Adjust liquidity"],
  ["operations.wallet.reverse", "Reverse wallet operations"],
  ["operations.transactions.view", "View transactions"],
  ["operations.commissions.view", "View commissions"],
  ["operations.commissions.manage", "Manage commission plans"],
  ["operations.verification.review", "Review verification"],
  ["operations.moderation.manage", "Manage moderation"],
  ["operations.reports.view", "View reports"],
  ["operations.support.manage", "Manage support"],
  ["operations.system_health.view", "View system health"],
  ["operations.audit.view", "View audit history"],
  ["operations.platform.view", "View platform controls"],
  ["operations.platform.manage", "Manage platform controls"],
] as const;

function isPlatformManager(access: OperationsAccess) {
  return access.permissions.includes("operations.platform.manage");
}

export function PlatformControlPanel({ access }: { access: OperationsAccess }) {
  const resource = useOperationsResource<PlatformControlPayload>(
    "/operations/platform",
    "Unable to load platform controls.",
  );
  const [activeTab, setActiveTab] = useState("features");
  const [featureEditor, setFeatureEditor] = useState<PlatformFeature | null>(null);
  const [newFeatureOpen, setNewFeatureOpen] = useState(false);
  const [workerEditor, setWorkerEditor] = useState<OperationsStaffMember | null>(null);
  const [newWorkerOpen, setNewWorkerOpen] = useState(false);
  const [workerRefreshKey, setWorkerRefreshKey] = useState(0);
  const manager = isPlatformManager(access);

  async function reload() {
    await resource.reload();
  }

  if (resource.loading && !resource.data) {
    return <LoadingState label="Loading platform controls" />;
  }

  if (resource.error || !resource.data) {
    return <ErrorState message={resource.error ?? "Platform controls are unavailable."} onRetry={() => void reload()} />;
  }

  const runtime = resource.data.runtime;

  return (
    <section className="space-y-5">
      <PanelHeader
        title="Platform control center"
        description="Manage operational configuration, access, availability, and release requests from one place."
        action={<RefreshButton loading={resource.loading} onClick={() => void reload()} />}
      />

      <div className="grid gap-3 md:grid-cols-4">
        <ControlMetric icon={ServerCog} label="Availability" value={runtime.maintenance.enabled ? "Maintenance" : "Online"} tone={runtime.maintenance.enabled ? "warning" : "positive"} />
        <ControlMetric icon={Wrench} label="Enabled features" value={`${runtime.features.filter((feature) => feature.enabled).length}/${runtime.features.length}`} />
        <ControlMetric icon={UsersRound} label="Registered modules" value={String(runtime.modules.length)} />
        <ControlMetric icon={Hammer} label="Release automation" value={resource.data.releaseAutomation.configured ? "Connected" : "Not configured"} tone={resource.data.releaseAutomation.configured ? "positive" : "warning"} />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
          <TabsTrigger value="features">Features</TabsTrigger>
          <TabsTrigger value="availability">Availability</TabsTrigger>
          <TabsTrigger value="workers">Workers</TabsTrigger>
          <TabsTrigger value="releases">Builds</TabsTrigger>
        </TabsList>

        <TabsContent value="features" className="mt-5 space-y-5">
          <FeaturePanel
            features={runtime.features}
            manager={manager}
            onAdd={() => setNewFeatureOpen(true)}
            onEdit={setFeatureEditor}
            onReload={() => void reload()}
          />
          <ArchitecturePanel modules={runtime.modules} />
        </TabsContent>

        <TabsContent value="availability" className="mt-5">
          <AvailabilityPanel runtime={runtime} manager={manager} onReload={() => void reload()} />
        </TabsContent>

        <TabsContent value="workers" className="mt-5">
          <WorkersPanel
            key={workerRefreshKey}
            manager={manager}
            onAdd={() => setNewWorkerOpen(true)}
            onEdit={setWorkerEditor}
            onReload={() => void reload()}
          />
        </TabsContent>

        <TabsContent value="releases" className="mt-5">
          <ReleasePanel
            automation={resource.data.releaseAutomation}
            releases={resource.data.releases}
            manager={manager}
            onReload={() => void reload()}
          />
        </TabsContent>
      </Tabs>

      <FeatureEditorDialog
        key={featureEditor?.key ?? "feature-editor"}
        feature={featureEditor}
        manager={manager}
        onOpenChange={(open) => {
          if (!open) setFeatureEditor(null);
        }}
        onComplete={() => void reload()}
      />
      <NewFeatureDialog
        open={newFeatureOpen}
        onOpenChange={setNewFeatureOpen}
        onComplete={() => void reload()}
      />
      <WorkerEditorDialog
        key={workerEditor?.id ?? "worker-editor"}
        worker={workerEditor}
        manager={manager}
        onOpenChange={(open) => {
          if (!open) setWorkerEditor(null);
        }}
        onComplete={() => {
          setWorkerRefreshKey((current) => current + 1);
          void reload();
        }}
      />
      <NewWorkerDialog
        open={newWorkerOpen}
        onOpenChange={setNewWorkerOpen}
        onComplete={() => {
          setWorkerRefreshKey((current) => current + 1);
          void reload();
        }}
      />
    </section>
  );
}

function ControlMetric({
  icon: Icon,
  label,
  value,
  tone = "default",
}: {
  icon: typeof ServerCog;
  label: string;
  value: string;
  tone?: "default" | "positive" | "warning";
}) {
  return (
    <div className="border bg-card px-4 py-4">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="h-4 w-4" />
        {label}
      </div>
      <div className={`mt-2 text-lg font-semibold ${tone === "positive" ? "text-emerald-600" : tone === "warning" ? "text-amber-600" : ""}`}>
        {value}
      </div>
    </div>
  );
}

function FeaturePanel({
  features,
  manager,
  onAdd,
  onEdit,
  onReload,
}: {
  features: PlatformFeature[];
  manager: boolean;
  onAdd: () => void;
  onEdit: (feature: PlatformFeature) => void;
  onReload: () => void;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, PlatformFeature[]>();
    features.forEach((feature) => {
      const current = map.get(feature.category) ?? [];
      current.push(feature);
      map.set(feature.category, current);
    });
    return [...map.entries()];
  }, [features]);

  async function toggleFeature(feature: PlatformFeature, enabled: boolean) {
    try {
      await apiFetch(`/operations/platform/features/${encodeURIComponent(feature.key)}`, {
        method: "PATCH",
        body: { enabled },
      });
      toast.success(`${feature.name} is now ${enabled ? "enabled" : "disabled"}.`);
      onReload();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "The feature could not be updated."));
    }
  }

  async function deleteFeature(feature: PlatformFeature) {
    if (feature.isCore) {
      toast.error("Core features can be turned off but cannot be deleted.");
      return;
    }
    const confirmed = await openConfirmDialog({
      title: `Delete ${feature.name}?`,
      description: "This removes the custom feature from the control registry.",
      confirmLabel: "Delete feature",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await apiFetch(`/operations/platform/features/${encodeURIComponent(feature.key)}`, { method: "DELETE" });
      toast.success("Feature deleted.");
      onReload();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "The feature could not be deleted."));
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-b">
        <div>
          <CardTitle>Feature registry</CardTitle>
          <CardDescription>Switch supported capabilities on or off. Core entries are enforced by the API.</CardDescription>
        </div>
        {manager ? (
          <Button type="button" size="sm" onClick={onAdd}>
            <Plus className="h-4 w-4" />
            Add feature
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-6 pt-6">
        {groups.map(([category, entries]) => (
          <div key={category} className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{category}</div>
            <div className="divide-y border">
              {entries.map((feature) => (
                <div key={feature.key} className="flex items-center gap-3 px-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="font-medium">{feature.name}</div>
                      {feature.isCore ? <StatusBadge value="CORE" /> : <StatusBadge value="CUSTOM" />}
                    </div>
                    <div className="mt-1 text-sm text-muted-foreground">{feature.description}</div>
                    <div className="mt-1 font-mono text-[11px] text-muted-foreground">{feature.key}</div>
                  </div>
                  <Switch
                    checked={feature.enabled}
                    disabled={!manager}
                    onCheckedChange={(enabled) => void toggleFeature(feature, enabled)}
                    aria-label={`Toggle ${feature.name}`}
                  />
                  {manager ? (
                    <>
                      <Button type="button" variant="ghost" size="icon" title={`Edit ${feature.name}`} onClick={() => onEdit(feature)}>
                        <Pencil className="h-4 w-4" />
                        <span className="sr-only">Edit feature</span>
                      </Button>
                      {!feature.isCore ? (
                        <Button type="button" variant="ghost" size="icon" title={`Delete ${feature.name}`} onClick={() => void deleteFeature(feature)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                          <span className="sr-only">Delete feature</span>
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function ArchitecturePanel({ modules }: { modules: PlatformControlPayload["runtime"]["modules"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Application architecture</CardTitle>
        <CardDescription>Registered modules and the operational flag that controls each user-facing area.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-2">
        {modules.map((module) => (
          <div key={module.key} className="border p-4">
            <div className="flex items-center gap-2">
              <Code2 className="h-4 w-4 text-primary" />
              <div className="font-medium">{module.name}</div>
              <StatusBadge value={module.enabled ? "ACTIVE" : "DISABLED"} />
            </div>
            <div className="mt-2 text-sm text-muted-foreground">{module.description}</div>
            <div className="mt-3 font-mono text-[11px] text-muted-foreground">
              {module.featureKey ? `controlled by ${module.featureKey}` : "always available to authorized staff"}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function AvailabilityPanel({
  runtime,
  manager,
  onReload,
}: {
  runtime: PlatformControlPayload["runtime"];
  manager: boolean;
  onReload: () => void;
}) {
  const [enabled, setEnabled] = useState(runtime.maintenance.enabled);
  const [message, setMessage] = useState(runtime.maintenance.message);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await apiFetch("/operations/platform/maintenance", {
        method: "PATCH",
        body: { enabled, message },
      });
      toast.success(enabled ? "Maintenance mode enabled." : "Application returned online.");
      onReload();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Availability settings could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Application availability</CardTitle>
        <CardDescription>Take normal user traffic offline while administrators retain recovery access.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center justify-between gap-4 border p-4">
          <div>
            <div className="font-medium">Maintenance mode</div>
            <div className="mt-1 text-sm text-muted-foreground">
              {enabled ? "Normal user API requests will receive a maintenance response." : "Normal user traffic is enabled."}
            </div>
          </div>
          <Switch checked={enabled} disabled={!manager} onCheckedChange={setEnabled} aria-label="Toggle maintenance mode" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="maintenance-message">User-facing message</Label>
          <Textarea id="maintenance-message" value={message} onChange={(event) => setMessage(event.target.value)} disabled={!manager} rows={4} />
        </div>
        {manager ? (
          <Button type="button" onClick={() => void save()} disabled={saving || message.trim().length < 10}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            Save availability
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

function WorkersPanel({
  manager,
  onAdd,
  onEdit,
  onReload,
}: {
  manager: boolean;
  onAdd: () => void;
  onEdit: (worker: OperationsStaffMember) => void;
  onReload: () => void;
}) {
  const resource = useOperationsResource<{ items: OperationsStaffMember[] }>(
    "/operations/platform/staff",
    "Unable to load workers.",
  );

  async function removeWorker(worker: OperationsStaffMember) {
    const confirmed = await openConfirmDialog({
      title: `Remove @${worker.username} from staff?`,
      description: "This returns the account to a normal user role and revokes its active sessions.",
      confirmLabel: "Remove worker",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await apiFetch(`/operations/users/${worker.id}/role`, {
        method: "PATCH",
        body: { role: "USER" },
      });
      toast.success(`@${worker.username} was removed from staff.`);
      await resource.reload();
      onReload();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "The worker could not be removed."));
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-b">
        <div>
          <CardTitle>Workers and access</CardTitle>
          <CardDescription>Add employees, change responsibilities, manage delegated permissions, or remove staff access.</CardDescription>
        </div>
        <div className="flex gap-2">
          <RefreshButton loading={resource.loading} onClick={() => void resource.reload()} />
          {manager ? (
            <Button type="button" size="sm" onClick={onAdd}>
              <UserPlus className="h-4 w-4" />
              Add worker
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="pt-6">
        {resource.loading && !resource.data ? (
          <LoadingState label="Loading workers" />
        ) : resource.error ? (
          <ErrorState message={resource.error} onRetry={() => void resource.reload()} />
        ) : !resource.data?.items.length ? (
          <EmptyState title="No workers configured" description="Assign a staff role to a user to create the first worker account." />
        ) : (
          <div className="divide-y border">
            {resource.data.items.map((worker) => (
              <div key={worker.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">@{worker.username}</div>
                  <div className="text-xs text-muted-foreground">{worker.email}</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {worker.staffProfile?.employeeCode ?? "No employee code"} · {worker.staffProfile?.department ?? "Unassigned department"}
                  </div>
                </div>
                <StatusBadge value={worker.role} />
                <StatusBadge value={worker.status} />
                {manager ? (
                  <>
                    <Button type="button" variant="ghost" size="icon" title="Edit worker" onClick={() => onEdit(worker)}>
                      <Pencil className="h-4 w-4" />
                      <span className="sr-only">Edit worker</span>
                    </Button>
                    <Button type="button" variant="ghost" size="icon" title="Remove worker" onClick={() => void removeWorker(worker)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                      <span className="sr-only">Remove worker</span>
                    </Button>
                  </>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ReleasePanel({
  automation,
  releases,
  manager,
  onReload,
}: {
  automation: PlatformControlPayload["releaseAutomation"];
  releases: ReleaseRequest[];
  manager: boolean;
  onReload: () => void;
}) {
  const [target, setTarget] = useState<ReleaseRequest["target"]>("WEB");
  const [versionLabel, setVersionLabel] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function requestBuild() {
    setSubmitting(true);
    try {
      await apiFetch("/operations/platform/releases", {
        method: "POST",
        body: { target, versionLabel: versionLabel.trim() || undefined, notes: notes.trim() || undefined },
      });
      toast.success("Release request recorded.");
      setVersionLabel("");
      setNotes("");
      onReload();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "The release request could not be created."));
    } finally {
      setSubmitting(false);
    }
  }

  async function retry(release: ReleaseRequest) {
    try {
      await apiFetch(`/operations/platform/releases/${release.id}/retry`, { method: "POST" });
      toast.success("Release request retried.");
      onReload();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "The release request could not be retried."));
    }
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Launch a new build</CardTitle>
          <CardDescription>
            Requests are dispatched to the configured GitHub Actions workflow. A request cannot build anything until that workflow and token are configured on the API service.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className={`flex items-center gap-2 border p-3 text-sm ${automation.configured ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5"}`}>
            <GitBranch className="h-4 w-4" />
            {automation.configured
              ? `Connected to ${automation.repository ?? "the release repository"} · ${automation.workflow} · ${automation.ref}`
              : "Release automation is not configured on the server."}
          </div>
          {manager ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Build target</Label>
                  <Select value={target} onValueChange={(value) => setTarget(value as ReleaseRequest["target"])}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="WEB">Web</SelectItem>
                      <SelectItem value="ANDROID">Android</SelectItem>
                      <SelectItem value="IOS">iPhone</SelectItem>
                      <SelectItem value="ALL">All targets</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="release-version">Version label</Label>
                  <Input id="release-version" value={versionLabel} onChange={(event) => setVersionLabel(event.target.value)} placeholder="1.0.0 or internal-2026-07-31" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="release-notes">Release notes</Label>
                <Textarea id="release-notes" value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
              </div>
              <Button type="button" onClick={() => void requestBuild()} disabled={submitting}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Hammer className="h-4 w-4" />}
                Request build
              </Button>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Release history</CardTitle>
          <CardDescription>Every request is retained with its provider status and failure reason.</CardDescription>
        </CardHeader>
        <CardContent>
          {!releases.length ? (
            <EmptyState title="No release requests" description="Build requests will appear here after an administrator starts one." />
          ) : (
            <div className="divide-y border">
              {releases.map((release) => (
                <div key={release.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{release.versionLabel || "Unlabeled build"} · {release.target}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{formatDateTime(release.createdAt)}{release.errorMessage ? ` · ${release.errorMessage}` : ""}</div>
                  </div>
                  <StatusBadge value={release.status} />
                  {manager && (release.status === "FAILED" || release.status === "BLOCKED") ? (
                    <Button type="button" variant="ghost" size="icon" title="Retry release" onClick={() => void retry(release)}>
                      <RefreshCw className="h-4 w-4" />
                      <span className="sr-only">Retry release</span>
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FeatureEditorDialog({
  feature,
  manager,
  onOpenChange,
  onComplete,
}: {
  feature: PlatformFeature | null;
  manager: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [name, setName] = useState(feature?.name ?? "");
  const [description, setDescription] = useState(feature?.description ?? "");
  const [category, setCategory] = useState(feature?.category ?? "");
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!feature) return;
    setSaving(true);
    try {
      await apiFetch(`/operations/platform/features/${encodeURIComponent(feature.key)}`, {
        method: "PATCH",
        body: { name, description, category },
      });
      toast.success("Feature updated.");
      onOpenChange(false);
      onComplete();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "The feature could not be updated."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(feature)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit feature</DialogTitle>
          <DialogDescription>{feature?.key}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={save}>
          <div className="space-y-2"><Label htmlFor="feature-name">Name</Label><Input id="feature-name" value={name} onChange={(event) => setName(event.target.value)} disabled={!manager} /></div>
          <div className="space-y-2"><Label htmlFor="feature-category">Category</Label><Input id="feature-category" value={category} onChange={(event) => setCategory(event.target.value)} disabled={!manager} /></div>
          <div className="space-y-2"><Label htmlFor="feature-description">Description</Label><Textarea id="feature-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={4} disabled={!manager} /></div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            {manager ? <Button type="submit" disabled={saving || description.trim().length < 10}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save feature</Button> : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NewFeatureDialog({
  open,
  onOpenChange,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Custom");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/operations/platform/features", {
        method: "POST",
        body: { key, name, category, description, enabled: true },
      });
      toast.success("Feature added.");
      setKey("");
      setName("");
      setDescription("");
      onOpenChange(false);
      onComplete();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "The feature could not be added."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add managed feature</DialogTitle><DialogDescription>Register a named operational capability for future module controls.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={save}>
          <div className="space-y-2"><Label htmlFor="new-feature-key">Feature key</Label><Input id="new-feature-key" value={key} onChange={(event) => setKey(event.target.value.toLowerCase())} placeholder="module.capability" required /></div>
          <div className="space-y-2"><Label htmlFor="new-feature-name">Name</Label><Input id="new-feature-name" value={name} onChange={(event) => setName(event.target.value)} required /></div>
          <div className="space-y-2"><Label htmlFor="new-feature-category">Category</Label><Input id="new-feature-category" value={category} onChange={(event) => setCategory(event.target.value)} required /></div>
          <div className="space-y-2"><Label htmlFor="new-feature-description">Description</Label><Textarea id="new-feature-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={4} minLength={10} required /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add feature</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function WorkerEditorDialog({
  worker,
  manager,
  onOpenChange,
  onComplete,
}: {
  worker: OperationsStaffMember | null;
  manager: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [role, setRole] = useState<OperationsRole>(worker?.role ?? "EMPLOYEE");
  const [title, setTitle] = useState(worker?.staffProfile?.title ?? "");
  const [department, setDepartment] = useState(worker?.staffProfile?.department ?? "");
  const [permissions, setPermissions] = useState<string[]>(worker?.staffProfile?.permissions ?? []);
  const [saving, setSaving] = useState(false);

  function togglePermission(permission: string) {
    setPermissions((current) => current.includes(permission) ? current.filter((entry) => entry !== permission) : [...current, permission]);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!worker) return;
    setSaving(true);
    try {
      await apiFetch(`/operations/users/${worker.id}/role`, {
        method: "PATCH",
        body: { role, title: title.trim() || null, department: department.trim() || null, permissions },
      });
      toast.success(`@${worker.username}'s staff access was updated.`);
      onOpenChange(false);
      onComplete();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "The worker could not be updated."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(worker)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Manage worker</DialogTitle><DialogDescription>@{worker?.username} · {worker?.staffProfile?.employeeCode}</DialogDescription></DialogHeader>
        <form className="space-y-5" onSubmit={save}>
          <div className="space-y-2"><Label>Role</Label><Select value={role} onValueChange={(value) => setRole(value as OperationsRole)} disabled={!manager}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{ROLE_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="worker-title">Title</Label><Input id="worker-title" value={title} onChange={(event) => setTitle(event.target.value)} disabled={!manager} /></div>
            <div className="space-y-2"><Label htmlFor="worker-department">Department</Label><Input id="worker-department" value={department} onChange={(event) => setDepartment(event.target.value)} disabled={!manager} /></div>
          </div>
          <div className="space-y-2">
            <Label>Additional permissions</Label>
            <div className="grid gap-2 border p-3 sm:grid-cols-2">
              {PERMISSION_OPTIONS.map(([permission, label]) => (
                <label key={permission} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={permissions.includes(permission)} onChange={() => togglePermission(permission)} disabled={!manager} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>{manager ? <Button type="submit" disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save worker</Button> : null}</DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NewWorkerDialog({
  open,
  onOpenChange,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<Array<{ id: string; username: string; email: string }>>([]);
  const [selected, setSelected] = useState<{ id: string; username: string; email: string } | null>(null);
  const [role, setRole] = useState<OperationsRole>("EMPLOYEE");
  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState("");
  const [saving, setSaving] = useState(false);

  async function search() {
    if (query.trim().length < 2) return;
    try {
      const result = await apiFetch<{ items: Array<{ id: string; username: string; email: string }> }>(
        `/operations/users?q=${encodeURIComponent(query.trim())}&role=USER&limit=20`,
      );
      setCandidates(result.items);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Users could not be loaded."));
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) {
      toast.error("Select a user first.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/operations/users/${selected.id}/role`, {
        method: "PATCH",
        body: { role, title: title.trim() || null, department: department.trim() || null, permissions: [] },
      });
      toast.success(`@${selected.username} is now a worker.`);
      setSelected(null);
      setCandidates([]);
      setQuery("");
      onOpenChange(false);
      onComplete();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "The worker could not be added."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add worker</DialogTitle><DialogDescription>Find an existing normal user and assign a staff role.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={save}>
          <div className="space-y-2"><Label htmlFor="worker-search">Find user</Label><div className="flex gap-2"><Input id="worker-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Username or email" /><Button type="button" variant="outline" onClick={() => void search()}><RefreshCw className="h-4 w-4" /><span className="sr-only">Search</span></Button></div></div>
          {candidates.length ? <div className="divide-y border">{candidates.map((candidate) => <button key={candidate.id} type="button" className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm ${selected?.id === candidate.id ? "bg-primary/10" : "hover:bg-muted"}`} onClick={() => setSelected(candidate)}><UsersRound className="h-4 w-4" /><span className="min-w-0 flex-1"><span className="block font-medium">@{candidate.username}</span><span className="block text-xs text-muted-foreground">{candidate.email}</span></span>{selected?.id === candidate.id ? <Check className="h-4 w-4 text-primary" /> : null}</button>)}</div> : null}
          {selected ? <div className="border bg-muted/30 p-3 text-sm">Selected <span className="font-medium">@{selected.username}</span></div> : null}
          <div className="space-y-2"><Label>Role</Label><Select value={role} onValueChange={(value) => setRole(value as OperationsRole)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{ROLE_OPTIONS.filter((option) => option.value !== "SUPER_ADMIN").map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>
          <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="new-worker-title">Title</Label><Input id="new-worker-title" value={title} onChange={(event) => setTitle(event.target.value)} /></div><div className="space-y-2"><Label htmlFor="new-worker-department">Department</Label><Input id="new-worker-department" value={department} onChange={(event) => setDepartment(event.target.value)} /></div></div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={saving || !selected}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}Add worker</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
