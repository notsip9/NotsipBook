"use client";

import {
  BadgePlus,
  Loader2,
  Search,
  ShieldCheck,
  UserCog,
  UserPlus,
} from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import type {
  AgentProfile,
  CommissionPlan,
  OperationsAccess,
  OperationsRole,
  OperationsUser,
  PaginationMeta,
} from "./operations-types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Metric,
  PanelHeader,
  RefreshButton,
  StatusBadge,
  formatAmount,
  formatDateTime,
  titleCase,
} from "./operations-ui";
import { useOperationsResource } from "./use-operations-resource";

const permissions = {
  usersManage: "operations.users.manage",
  rolesManage: "operations.roles.manage",
  agentsManage: "operations.agents.manage",
};

type UserRole = OperationsRole | "USER";

export function UsersPanel({ access }: { access: OperationsAccess }) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const path = useMemo(() => {
    const search = new URLSearchParams({ limit: "100" });
    if (deferredQuery.trim()) {
      search.set("q", deferredQuery.trim());
    }
    return `/operations/users?${search.toString()}`;
  }, [deferredQuery]);
  const resource = useOperationsResource<{ items: OperationsUser[]; meta: PaginationMeta }>(
    path,
    "Unable to load user accounts.",
  );
  const [roleUser, setRoleUser] = useState<OperationsUser | null>(null);
  const [statusUser, setStatusUser] = useState<OperationsUser | null>(null);
  const canManageRoles = access.permissions.includes(permissions.rolesManage);
  const canManageUsers = access.permissions.includes(permissions.usersManage);

  return (
    <section className="space-y-5">
      <PanelHeader
        title="User management"
        description="Review account access, status, verification, staff assignments, and wallet balances."
        action={<RefreshButton loading={resource.loading} onClick={() => void resource.reload()} />}
      />
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search username, email, or agent code"
          className="pl-9"
        />
      </div>

      {resource.loading && !resource.data ? (
        <LoadingState label="Loading user accounts" />
      ) : resource.error ? (
        <ErrorState message={resource.error} onRetry={() => void resource.reload()} />
      ) : !resource.data?.items.length ? (
        <EmptyState title="No users found" description="Try a different search or filter." />
      ) : (
        <div className="border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Verification</TableHead>
                <TableHead className="text-right">Wallet</TableHead>
                <TableHead>Last active</TableHead>
                {canManageRoles || canManageUsers ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {resource.data.items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <div className="flex min-w-56 items-center gap-3">
                      <Avatar className="h-9 w-9">
                        <AvatarImage src={user.profilePictureUrl ?? undefined} />
                        <AvatarFallback>{user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="truncate font-medium">@{user.username}</div>
                        <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div>{titleCase(user.role)}</div>
                    {user.staffProfile ? (
                      <div className="text-xs text-muted-foreground">
                        {user.staffProfile.employeeCode}
                      </div>
                    ) : user.agentProfile ? (
                      <div className="text-xs text-muted-foreground">
                        {user.agentProfile.agentCode}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={user.status} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={user.verificationStatus} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatAmount(user.walletAccount?.balanceNotsip ?? "0")}
                  </TableCell>
                  <TableCell>{formatDateTime(user.lastActive)}</TableCell>
                  {canManageRoles || canManageUsers ? (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {canManageRoles ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Manage role"
                            onClick={() => setRoleUser(user)}
                          >
                            <UserCog className="h-4 w-4" />
                            <span className="sr-only">Manage role</span>
                          </Button>
                        ) : null}
                        {canManageUsers ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Manage account status"
                            onClick={() => setStatusUser(user)}
                          >
                            <ShieldCheck className="h-4 w-4" />
                            <span className="sr-only">Manage account status</span>
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <RoleDialog
        key={roleUser?.id ?? "role-dialog"}
        user={roleUser}
        actorRole={access.role}
        onOpenChange={(open) => {
          if (!open) {
            setRoleUser(null);
          }
        }}
        onComplete={() => void resource.reload()}
      />
      <AccountStatusDialog
        key={statusUser?.id ?? "status-dialog"}
        user={statusUser}
        onOpenChange={(open) => {
          if (!open) {
            setStatusUser(null);
          }
        }}
        onComplete={() => void resource.reload()}
      />
    </section>
  );
}

function RoleDialog({
  user,
  actorRole,
  onOpenChange,
  onComplete,
}: {
  user: OperationsUser | null;
  actorRole: OperationsRole;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [role, setRole] = useState<UserRole>(user?.role ?? "USER");
  const [title, setTitle] = useState(user?.staffProfile?.title ?? "");
  const [department, setDepartment] = useState(user?.staffProfile?.department ?? "");
  const [submitting, setSubmitting] = useState(false);
  const staffRole = role === "EMPLOYEE" || role === "MODERATOR" || role === "ADMIN" || role === "SUPER_ADMIN";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/operations/users/${user.id}/role`, {
        method: "PATCH",
        body: {
          role,
          title: staffRole ? title.trim() || null : undefined,
          department: staffRole ? department.trim() || null : undefined,
        },
      });
      toast.success(`@${user.username}'s role was updated.`);
      onOpenChange(false);
      onComplete();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The role could not be updated."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(user)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Manage role</DialogTitle>
          <DialogDescription>
            Assign platform responsibilities for @{user?.username}. Existing sessions are revoked
            when the role changes.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label>Role</Label>
            <Select value={role} onValueChange={(value) => setRole(value as UserRole)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="USER">User</SelectItem>
                {user?.agentProfile ? <SelectItem value="AGENT">Agent</SelectItem> : null}
                <SelectItem value="EMPLOYEE">Employee</SelectItem>
                <SelectItem value="MODERATOR">Moderator</SelectItem>
                <SelectItem value="ADMIN">Administrator</SelectItem>
                {actorRole === "SUPER_ADMIN" ? (
                  <SelectItem value="SUPER_ADMIN">Super administrator</SelectItem>
                ) : null}
              </SelectContent>
            </Select>
          </div>
          {staffRole ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="staff-title">Title</Label>
                <Input id="staff-title" value={title} onChange={(event) => setTitle(event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="staff-department">Department</Label>
                <Input
                  id="staff-department"
                  value={department}
                  onChange={(event) => setDepartment(event.target.value)}
                />
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Update role
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AccountStatusDialog({
  user,
  onOpenChange,
  onComplete,
}: {
  user: OperationsUser | null;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [status, setStatus] = useState<"ACTIVE" | "SUSPENDED" | "DISABLED">(
    user?.status ?? "ACTIVE",
  );
  const [reason, setReason] = useState(user?.statusReason ?? "");
  const [suspendedUntil, setSuspendedUntil] = useState(
    user?.suspendedUntil
      ? new Date(user.suspendedUntil).toISOString().slice(0, 16)
      : "",
  );
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/operations/users/${user.id}/status`, {
        method: "PATCH",
        body: {
          status,
          reason,
          suspendedUntil:
            status === "SUSPENDED" && suspendedUntil
              ? new Date(suspendedUntil).toISOString()
              : null,
        },
      });
      toast.success(`@${user.username}'s account status was updated.`);
      setReason("");
      setSuspendedUntil("");
      onOpenChange(false);
      onComplete();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The account status could not be updated."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(user)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Manage account status</DialogTitle>
          <DialogDescription>
            Suspend, disable, or restore @{user?.username}. Restrictive changes revoke active
            sessions and create a moderation record.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={(value) => setStatus(value as typeof status)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="SUSPENDED">Suspended</SelectItem>
                <SelectItem value="DISABLED">Disabled</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {status === "SUSPENDED" ? (
            <div className="space-y-2">
              <Label htmlFor="suspended-until">Suspension ends</Label>
              <Input
                id="suspended-until"
                type="datetime-local"
                value={suspendedUntil}
                onChange={(event) => setSuspendedUntil(event.target.value)}
              />
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="status-reason">Reason</Label>
            <Textarea
              id="status-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              minLength={3}
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || reason.trim().length < 3}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Update status
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AgentsPanel({ access }: { access: OperationsAccess }) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const path = useMemo(() => {
    const search = new URLSearchParams({ limit: "100" });
    if (deferredQuery.trim()) {
      search.set("q", deferredQuery.trim());
    }
    return `/operations/agents?${search.toString()}`;
  }, [deferredQuery]);
  const resource = useOperationsResource<{ items: AgentProfile[]; meta: PaginationMeta }>(
    path,
    "Unable to load agent accounts.",
  );
  const plans = useOperationsResource<{ items: CommissionPlan[] }>(
    access.permissions.includes(permissions.agentsManage)
      ? "/operations/commission-plans"
      : null,
    "Unable to load commission plans.",
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [editAgent, setEditAgent] = useState<AgentProfile | null>(null);
  const canManage = access.permissions.includes(permissions.agentsManage);

  return (
    <section className="space-y-5">
      <PanelHeader
        title="Agent network"
        description="Manage reseller identities, verification, tiers, hierarchy, commission plans, and liquidity."
        action={
          canManage ? (
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <BadgePlus className="h-4 w-4" />
              New agent
            </Button>
          ) : null
        }
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search agent code, business, shop, or username"
            className="pl-9"
          />
        </div>
        <RefreshButton loading={resource.loading} onClick={() => void resource.reload()} />
      </div>

      {resource.loading && !resource.data ? (
        <LoadingState label="Loading agent network" />
      ) : resource.error ? (
        <ErrorState message={resource.error} onRetry={() => void resource.reload()} />
      ) : !resource.data?.items.length ? (
        <EmptyState title="No agents found" description="Create an agent account or try another search." />
      ) : (
        <div className="border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Agent</TableHead>
                <TableHead>Tier</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>KYC</TableHead>
                <TableHead className="text-right">Float</TableHead>
                <TableHead className="text-right">Cash</TableHead>
                <TableHead>Commission</TableHead>
                {canManage ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {resource.data.items.map((agent) => (
                <TableRow key={agent.id}>
                  <TableCell>
                    <div className="flex min-w-60 items-center gap-3">
                      <Avatar className="h-9 w-9">
                        <AvatarImage src={agent.user.profilePictureUrl ?? undefined} />
                        <AvatarFallback>{agent.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="truncate font-medium">{agent.businessName}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {agent.agentCode} · @{agent.user.username}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{titleCase(agent.tier)}</TableCell>
                  <TableCell>
                    <StatusBadge value={agent.status} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={agent.kycStatus} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatAmount(agent.liquidityAccount?.floatBalanceNotsip ?? "0")}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatAmount(agent.liquidityAccount?.cashBalanceRwf ?? "0", "RWF")}
                  </TableCell>
                  <TableCell>{agent.commissionPlan?.name ?? "Not assigned"}</TableCell>
                  {canManage ? (
                    <TableCell>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title="Manage agent"
                        onClick={() => setEditAgent(agent)}
                      >
                        <UserCog className="h-4 w-4" />
                        <span className="sr-only">Manage agent</span>
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <CreateAgentDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        commissionPlans={plans.data?.items ?? []}
        onComplete={() => void resource.reload()}
      />
      <EditAgentDialog
        key={editAgent?.id ?? "agent-dialog"}
        agent={editAgent}
        commissionPlans={plans.data?.items ?? []}
        onOpenChange={(open) => {
          if (!open) {
            setEditAgent(null);
          }
        }}
        onComplete={() => void resource.reload()}
      />
    </section>
  );
}

function CreateAgentDialog({
  open,
  onOpenChange,
  commissionPlans,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commissionPlans: CommissionPlan[];
  onComplete: () => void;
}) {
  const [userQuery, setUserQuery] = useState("");
  const deferredQuery = useDeferredValue(userQuery);
  const users = useOperationsResource<{ items: OperationsUser[]; meta: PaginationMeta }>(
    open && deferredQuery.trim().length >= 2
      ? `/operations/users?q=${encodeURIComponent(deferredQuery.trim())}&role=USER&limit=20`
      : null,
    "Unable to find eligible users.",
  );
  const [userId, setUserId] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [shopName, setShopName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [district, setDistrict] = useState("");
  const [tier, setTier] = useState<AgentProfile["tier"]>("STANDARD");
  const [commissionPlanId, setCommissionPlanId] = useState("none");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch("/operations/agents", {
        method: "POST",
        body: {
          userId,
          businessName,
          shopName: shopName.trim() || undefined,
          phoneNumber: phoneNumber.trim() || undefined,
          district: district.trim() || undefined,
          tier,
          commissionPlanId: commissionPlanId === "none" ? undefined : commissionPlanId,
          status: "PENDING",
          kycStatus: "UNVERIFIED",
        },
      });
      toast.success("Agent account created.");
      setUserQuery("");
      setUserId("");
      setBusinessName("");
      setShopName("");
      setPhoneNumber("");
      setDistrict("");
      setTier("STANDARD");
      setCommissionPlanId("none");
      onOpenChange(false);
      onComplete();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The agent account could not be created."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create agent account</DialogTitle>
          <DialogDescription>
            Attach an operational profile to an existing user. New agents remain pending until KYC
            is verified and an administrator activates the account.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor="agent-user-search">User account</Label>
            <Input
              id="agent-user-search"
              value={userQuery}
              onChange={(event) => {
                setUserQuery(event.target.value);
                setUserId("");
              }}
              placeholder="Search username or email"
            />
            {users.data?.items.length ? (
              <div className="max-h-40 overflow-y-auto border p-1">
                {users.data.items.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      setUserId(user.id);
                      setUserQuery(`${user.username} · ${user.email}`);
                    }}
                  >
                    <span>@{user.username}</span>
                    {userId === user.id ? <ShieldCheck className="h-4 w-4 text-primary" /> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="agent-business">Business name</Label>
              <Input
                id="agent-business"
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-shop">Shop name</Label>
              <Input id="agent-shop" value={shopName} onChange={(event) => setShopName(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-phone">Phone number</Label>
              <Input
                id="agent-phone"
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-district">District</Label>
              <Input id="agent-district" value={district} onChange={(event) => setDistrict(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Tier</Label>
              <Select value={tier} onValueChange={(value) => setTier(value as AgentProfile["tier"])}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STANDARD">Standard</SelectItem>
                  <SelectItem value="SILVER">Silver</SelectItem>
                  <SelectItem value="GOLD">Gold</SelectItem>
                  <SelectItem value="DISTRIBUTOR">Distributor</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Commission plan</Label>
              <Select value={commissionPlanId} onValueChange={setCommissionPlanId}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not assigned</SelectItem>
                  {commissionPlans.map((plan) => (
                    <SelectItem key={plan.id} value={plan.id}>
                      {plan.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !userId || businessName.trim().length < 2}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Create agent
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditAgentDialog({
  agent,
  commissionPlans,
  onOpenChange,
  onComplete,
}: {
  agent: AgentProfile | null;
  commissionPlans: CommissionPlan[];
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [status, setStatus] = useState<AgentProfile["status"]>(agent?.status ?? "PENDING");
  const [kycStatus, setKycStatus] = useState<AgentProfile["kycStatus"]>(
    agent?.kycStatus ?? "UNVERIFIED",
  );
  const [tier, setTier] = useState<AgentProfile["tier"]>(agent?.tier ?? "STANDARD");
  const [commissionPlanId, setCommissionPlanId] = useState(
    agent?.commissionPlanId ?? "none",
  );
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agent) {
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/operations/agents/${agent.id}`, {
        method: "PATCH",
        body: {
          status,
          kycStatus,
          tier,
          commissionPlanId: commissionPlanId === "none" ? null : commissionPlanId,
        },
      });
      toast.success(`${agent.agentCode} was updated.`);
      onOpenChange(false);
      onComplete();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The agent account could not be updated."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(agent)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Manage agent</DialogTitle>
          <DialogDescription>
            Update {agent?.agentCode}. Cash operations require both verified KYC and active status.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={status} onValueChange={(value) => setStatus(value as AgentProfile["status"])}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="SUSPENDED">Suspended</SelectItem>
                  <SelectItem value="CLOSED">Closed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>KYC status</Label>
              <Select
                value={kycStatus}
                onValueChange={(value) => setKycStatus(value as AgentProfile["kycStatus"])}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="UNVERIFIED">Unverified</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="VERIFIED">Verified</SelectItem>
                  <SelectItem value="REJECTED">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Tier</Label>
              <Select value={tier} onValueChange={(value) => setTier(value as AgentProfile["tier"])}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STANDARD">Standard</SelectItem>
                  <SelectItem value="SILVER">Silver</SelectItem>
                  <SelectItem value="GOLD">Gold</SelectItem>
                  <SelectItem value="DISTRIBUTOR">Distributor</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Commission plan</Label>
              <Select value={commissionPlanId} onValueChange={setCommissionPlanId}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not assigned</SelectItem>
                  {commissionPlans.map((plan) => (
                    <SelectItem key={plan.id} value={plan.id}>
                      {plan.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 border-y py-4">
            <Metric
              label="Electronic float"
              value={formatAmount(agent?.liquidityAccount?.floatBalanceNotsip ?? "0")}
            />
            <Metric
              label="Recorded cash"
              value={formatAmount(agent?.liquidityAccount?.cashBalanceRwf ?? "0", "RWF")}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting || (status === "ACTIVE" && kycStatus !== "VERIFIED")}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Update agent
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
