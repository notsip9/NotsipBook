export type OperationsRole =
  | "AGENT"
  | "EMPLOYEE"
  | "MODERATOR"
  | "ADMIN"
  | "SUPER_ADMIN";

export type OperationsAccess = {
  role: OperationsRole;
  staffEnabled: boolean;
  agentEnabled: boolean;
  agent: {
    id: string;
    agentCode: string;
    status: "PENDING" | "ACTIVE" | "SUSPENDED" | "CLOSED";
    kycStatus: "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
    tier: "STANDARD" | "SILVER" | "GOLD" | "DISTRIBUTOR";
  } | null;
  permissions: string[];
};

export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type StaffDashboardPayload = {
  mode: "staff";
  access: OperationsAccess;
  summary: {
    users: number;
    activeUsers: number;
    agents: number;
    activeAgents: number;
    pendingVerification: number;
    openReports: number;
    openTickets: number;
    todayOperations: number;
    todayAmountNotsip: string;
    todayCashRwf: string;
    todayCommissionNotsip: string;
    failedOutbox: number;
    failedMedia: number;
  };
};

export type AgentDashboard = {
  agent: {
    id: string;
    agentCode: string;
    businessName: string;
    shopName: string | null;
    tier: "STANDARD" | "SILVER" | "GOLD" | "DISTRIBUTOR";
    status: "PENDING" | "ACTIVE" | "SUSPENDED" | "CLOSED";
    kycStatus: "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
    user: {
      id: string;
      username: string;
      profilePictureUrl: string | null;
    };
    liquidity: {
      cashBalanceRwf: string;
      floatBalanceNotsip: string;
    };
    commissionPlan: {
      id: string;
      name: string;
      depositBps: number;
      withdrawalBps: number;
    } | null;
  };
  today: Array<{
    type: string;
    count: number;
    amountNotsip: string;
    cashAmountRwf: string;
    commissionNotsip: string;
  }>;
  pendingCommissionNotsip: string;
  recentOperations: WalletOperation[];
};

export type AgentDashboardPayload = {
  mode: "agent";
  access: OperationsAccess;
  dashboard: AgentDashboard;
};

export type OperationsDashboardPayload = StaffDashboardPayload | AgentDashboardPayload;

export type OperationsUser = {
  id: string;
  username: string;
  email: string;
  role: OperationsRole | "USER";
  status: "ACTIVE" | "SUSPENDED" | "DISABLED";
  statusReason: string | null;
  suspendedUntil: string | null;
  accountType: string | null;
  verificationStatus: string;
  verifiedAt: string | null;
  profilePictureUrl: string | null;
  createdAt: string;
  lastActive: string | null;
  lastLogin: string | null;
  staffProfile: {
    employeeCode: string;
    title: string | null;
    department: string | null;
    status: string;
    permissions: string[];
  } | null;
  agentProfile: {
    id: string;
    agentCode: string;
    businessName: string;
    shopName: string | null;
    tier: string;
    status: string;
    kycStatus: string;
  } | null;
  walletAccount: {
    balanceNotsip: string;
  } | null;
};

export type CustomerLookup = {
  id: string;
  username: string;
  profilePictureUrl: string | null;
};

export type CommissionPlan = {
  id: string;
  name: string;
  depositBps: number;
  withdrawalBps: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AgentProfile = {
  id: string;
  userId: string;
  agentCode: string;
  businessName: string;
  shopName: string | null;
  phoneNumber: string | null;
  countryCode: string;
  district: string | null;
  sector: string | null;
  cell: string | null;
  address: string | null;
  tier: "STANDARD" | "SILVER" | "GOLD" | "DISTRIBUTOR";
  status: "PENDING" | "ACTIVE" | "SUSPENDED" | "CLOSED";
  kycStatus: "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
  commissionPlanId: string | null;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    username: string;
    email: string;
    profilePictureUrl: string | null;
    status: string;
  };
  commissionPlan: CommissionPlan | null;
  liquidityAccount: {
    cashBalanceRwf: string;
    floatBalanceNotsip: string;
  } | null;
  supervisorAgent: {
    id: string;
    agentCode: string;
    businessName: string;
  } | null;
};

export type WalletOperation = {
  id: string;
  reference: string;
  type: "CASH_IN" | "CASH_OUT" | "FLOAT_ADJUSTMENT" | "CASH_ADJUSTMENT" | "REVERSAL";
  status: "COMPLETED" | "REVERSED";
  agentId: string | null;
  customerId: string | null;
  initiatedById: string;
  originalOperationId: string | null;
  amountNotsip: string;
  cashAmountRwf: string;
  feeNotsip: string;
  commissionNotsip: string;
  externalReference: string | null;
  note: string | null;
  reversedAt: string | null;
  createdAt: string;
  customer?: {
    id: string;
    username: string;
  } | null;
  agent?: {
    id: string;
    agentCode: string;
    businessName: string;
    user: {
      id: string;
      username: string;
    };
  } | null;
  initiatedBy?: {
    id: string;
    username: string;
    role: string;
  };
  reversal?: {
    id: string;
    reference: string;
    createdAt: string;
  } | null;
};

export type CommissionEntry = {
  id: string;
  amountNotsip: string;
  status: "PENDING" | "PAID" | "REVERSED";
  paidAt: string | null;
  createdAt: string;
  agent: {
    id: string;
    agentCode: string;
    businessName: string;
  };
  operation: {
    id: string;
    reference: string;
    type: string;
    createdAt: string;
  };
};

export type VerificationApplication = {
  id: string;
  userId: string;
  applicantType: string;
  status: "UNVERIFIED" | "PENDING" | "NEEDS_MORE_INFO" | "APPROVED" | "REJECTED" | "REVOKED";
  countryCode: string;
  fullName: string;
  profession: string | null;
  licenseNumber: string | null;
  licensingAuthority: string | null;
  institutionName: string | null;
  programName: string | null;
  applicantNote: string | null;
  reviewerNote: string | null;
  verifiedCredentialSummary: string | null;
  submittedAt: string;
  user?: {
    id: string;
    username: string;
    email: string;
    profilePictureUrl: string | null;
  };
  documents: Array<{
    id: string;
    label: string;
    url: string;
  }>;
};

export type UserReport = {
  id: string;
  reason: string;
  details: string | null;
  status: "OPEN" | "REVIEWED" | "RESOLVED" | "DISMISSED";
  createdAt: string;
  reporter: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  };
  reported: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
    status: string;
  };
};

export type MediaReviewItem = {
  id: string;
  purpose: string;
  mimeType: string;
  sizeBytes: number;
  publicUrl: string;
  thumbnailUrl: string | null;
  processingStatus: string;
  moderationStatus: "PENDING" | "APPROVED" | "REJECTED" | "FLAGGED";
  createdAt: string;
  owner: {
    id: string;
    username: string;
  };
};

export type SupportTicket = {
  id: string;
  reference: string;
  subject: string;
  description: string;
  category: string;
  status: "OPEN" | "IN_PROGRESS" | "WAITING_CUSTOMER" | "RESOLVED" | "CLOSED";
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: {
    id: string;
    username: string;
    role: string;
  };
  customer: {
    id: string;
    username: string;
  } | null;
  assignedTo: {
    id: string;
    username: string;
  } | null;
  messages: Array<{
    id: string;
    body: string;
    internal: boolean;
    createdAt: string;
    author: {
      id: string;
      username: string;
      role: string;
    };
  }>;
};

export type AuditLogItem = {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: unknown;
  createdAt: string;
  actor: {
    id: string;
    username: string;
    role: string;
  } | null;
  targetUser: {
    id: string;
    username: string;
  } | null;
};

export type SystemHealth = {
  database: { status: string };
  queues: { activeOutbox: number; failedOutbox: number };
  media: { pending: number; failed: number };
  operations: { openTickets: number; openReports: number; activeSessions: number };
};

export type OperationsAnalytics = {
  periodDays: number;
  newUsers: number;
  newAgents: number;
  usersByRole: Array<{ role: string; count: number }>;
  operationsByType: Array<{
    type: string;
    count: number;
    amountNotsip: string;
    cashAmountRwf: string;
    commissionNotsip: string;
  }>;
  totals: {
    amountNotsip: string;
    cashAmountRwf: string;
    commissionNotsip: string;
  };
};

export type PlatformFeature = {
  key: string;
  name: string;
  description: string;
  category: string;
  enabled: boolean;
  isCore: boolean;
  updatedAt: string | null;
};

export type PlatformModule = {
  key: string;
  name: string;
  description: string;
  featureKey: string | null;
  enabled: boolean;
};

export type ReleaseRequest = {
  id: string;
  target: "WEB" | "ANDROID" | "IOS" | "ALL";
  versionLabel: string | null;
  notes: string | null;
  status: string;
  provider: string | null;
  externalId: string | null;
  errorMessage: string | null;
  requestedById: string;
  dispatchedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OperationsStaffMember = {
  id: string;
  username: string;
  email: string;
  role: "EMPLOYEE" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN";
  status: "ACTIVE" | "SUSPENDED" | "DISABLED";
  staffProfile: {
    employeeCode: string;
    title: string | null;
    department: string | null;
    status: string;
    permissions: string[];
  } | null;
};

export type PlatformControlPayload = {
  runtime: {
    maintenance: {
      enabled: boolean;
      message: string;
      updatedAt: string | null;
    };
    features: PlatformFeature[];
    modules: PlatformModule[];
  };
  coreFeatures: Array<{
    key: string;
    name: string;
    description: string;
    category: string;
  }>;
  modules: Array<{
    key: string;
    name: string;
    description: string;
    featureKey: string | null;
  }>;
  releaseAutomation: {
    configured: boolean;
    repository: string | null;
    workflow: string;
    ref: string;
  };
  releases: ReleaseRequest[];
};
