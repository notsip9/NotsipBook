"use client"

import type { ChangeEvent } from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Building2, ClipboardCheck, FileUp, GraduationCap, Loader2, ShieldCheck, Stethoscope } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/components/providers/auth-provider"
import { ApiError, apiFetch, isNetworkConnectionError } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { getMediaUploadStageLabel, uploadMediaFile } from "@/lib/api/upload-media"
import {
  formatApplicantType,
  formatVerificationStatus,
  VerificationBadge,
  type VerificationApplicantType,
  type VerificationStatus,
} from "./verification-badge"

type VerificationDocumentType =
  | "LICENSE"
  | "STUDENT_ID"
  | "INSTITUTION_LETTER"
  | "GOVERNMENT_ID"
  | "DIPLOMA"
  | "EMPLOYMENT_LETTER"
  | "OTHER"

type InstitutionType =
  | "HOSPITAL"
  | "CLINIC"
  | "MINISTRY"
  | "UNIVERSITY"
  | "MEDICAL_SCHOOL"
  | "NGO"
  | "PHARMACY"
  | "PROFESSIONAL_COUNCIL"
  | "OTHER"

type VerificationDocument = {
  id: string
  documentType: VerificationDocumentType
  label: string
  url: string
  mediaObjectId: string | null
  createdAt: string
}

type VerificationApplication = {
  id: string
  userId: string
  applicantType: VerificationApplicantType
  status: VerificationStatus
  countryCode: string
  fullName: string
  profession: string | null
  licenseNumber: string | null
  licensingAuthority: string | null
  institutionName: string | null
  institutionType: InstitutionType | null
  studentId: string | null
  programName: string | null
  expectedGraduationDate: string | null
  applicantNote: string | null
  reviewerNote: string | null
  verifiedCredentialSummary: string | null
  submittedAt: string
  reviewedAt: string | null
  createdAt: string
  updatedAt: string
  user?: {
    id: string
    username: string
    email: string
    profilePictureUrl: string | null
    verificationStatus: VerificationStatus
    accountType: VerificationApplicantType | null
  }
  reviewedBy?: {
    id: string
    username: string
  } | null
  documents: VerificationDocument[]
}

type VerificationMePayload = {
  status: {
    accountType: VerificationApplicantType | null
    verificationStatus: VerificationStatus
    verifiedAt: string | null
    verifiedCredentialSummary: string | null
  }
  latestApplication: VerificationApplication | null
  applications: VerificationApplication[]
}

type VerificationApplicationsPayload = {
  items: VerificationApplication[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

type VerificationFormState = {
  applicantType: VerificationApplicantType
  countryCode: string
  fullName: string
  profession: string
  licenseNumber: string
  licensingAuthority: string
  institutionName: string
  institutionType: InstitutionType
  authorityName: string
  websiteUrl: string
  studentId: string
  programName: string
  expectedGraduationDate: string
  applicantNote: string
  documentType: VerificationDocumentType
  documentLabel: string
}

const applicantOptions: Array<{ value: VerificationApplicantType; label: string; icon: typeof Stethoscope }> = [
  { value: "CLINICIAN", label: "Clinician", icon: Stethoscope },
  { value: "HEALTH_WORKER", label: "Health worker", icon: ShieldCheck },
  { value: "STUDENT", label: "Student", icon: GraduationCap },
  { value: "INSTITUTION_STAFF", label: "Institution staff", icon: Building2 },
  { value: "INSTITUTION", label: "Institution", icon: Building2 },
  { value: "OTHER", label: "Other", icon: ClipboardCheck },
]

const documentTypeOptions: Array<{ value: VerificationDocumentType; label: string }> = [
  { value: "LICENSE", label: "License" },
  { value: "STUDENT_ID", label: "Student ID" },
  { value: "INSTITUTION_LETTER", label: "Institution letter" },
  { value: "GOVERNMENT_ID", label: "Government ID" },
  { value: "DIPLOMA", label: "Diploma" },
  { value: "EMPLOYMENT_LETTER", label: "Employment letter" },
  { value: "OTHER", label: "Other" },
]

const institutionTypeOptions: Array<{ value: InstitutionType; label: string }> = [
  { value: "HOSPITAL", label: "Hospital" },
  { value: "CLINIC", label: "Clinic" },
  { value: "MINISTRY", label: "Ministry" },
  { value: "UNIVERSITY", label: "University" },
  { value: "MEDICAL_SCHOOL", label: "Medical school" },
  { value: "NGO", label: "NGO" },
  { value: "PHARMACY", label: "Pharmacy" },
  { value: "PROFESSIONAL_COUNCIL", label: "Professional council" },
  { value: "OTHER", label: "Other" },
]

const reviewStatusOptions: Array<{ value: VerificationStatus; label: string }> = [
  { value: "PENDING", label: "Pending" },
  { value: "NEEDS_MORE_INFO", label: "Needs info" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "REVOKED", label: "Revoked" },
]

function createInitialForm(displayName = ""): VerificationFormState {
  return {
    applicantType: "CLINICIAN",
    countryCode: "",
    fullName: displayName,
    profession: "",
    licenseNumber: "",
    licensingAuthority: "",
    institutionName: "",
    institutionType: "HOSPITAL",
    authorityName: "",
    websiteUrl: "",
    studentId: "",
    programName: "",
    expectedGraduationDate: "",
    applicantNote: "",
    documentType: "LICENSE",
    documentLabel: "Professional license",
  }
}

function defaultDocumentTypeForApplicant(applicantType: VerificationApplicantType): VerificationDocumentType {
  switch (applicantType) {
    case "STUDENT":
      return "STUDENT_ID"
    case "INSTITUTION":
      return "INSTITUTION_LETTER"
    case "INSTITUTION_STAFF":
      return "EMPLOYMENT_LETTER"
    case "HEALTH_WORKER":
    case "CLINICIAN":
      return "LICENSE"
    default:
      return "OTHER"
  }
}

function defaultDocumentLabelForApplicant(applicantType: VerificationApplicantType) {
  switch (applicantType) {
    case "STUDENT":
      return "Student ID"
    case "INSTITUTION":
      return "Institution registration letter"
    case "INSTITUTION_STAFF":
      return "Employment letter"
    case "HEALTH_WORKER":
    case "CLINICIAN":
      return "Professional license"
    default:
      return "Verification document"
  }
}

function formatDate(value: string | null | undefined) {
  if (!value) {
    return "Not recorded"
  }

  try {
    return new Date(value).toLocaleDateString()
  } catch {
    return "Not recorded"
  }
}

function cleanText(value: string) {
  const trimmed = value.trim()
  return trimmed ? trimmed : undefined
}

function isLicensedApplicant(applicantType: VerificationApplicantType) {
  return applicantType === "CLINICIAN" || applicantType === "HEALTH_WORKER"
}

function needsInstitution(applicantType: VerificationApplicantType) {
  return applicantType === "STUDENT" || applicantType === "INSTITUTION" || applicantType === "INSTITUTION_STAFF"
}

function ApplicationSummary({ application }: { application: VerificationApplication }) {
  return (
    <div className="rounded-lg border bg-background/70 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium">{formatApplicantType(application.applicantType)}</div>
        <VerificationBadge status={application.status} compact />
      </div>
      <div className="mt-2 grid gap-1 text-muted-foreground">
        <div>{application.fullName}</div>
        <div>{application.countryCode}</div>
        {application.verifiedCredentialSummary && <div>{application.verifiedCredentialSummary}</div>}
        {application.reviewerNote && <div>Reviewer note: {application.reviewerNote}</div>}
        <div>Submitted {formatDate(application.submittedAt)}</div>
      </div>
    </div>
  )
}

export function VerificationPanel() {
  const { user, refresh } = useAuth()
  const [payload, setPayload] = useState<VerificationMePayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [applicationOpen, setApplicationOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [documentFile, setDocumentFile] = useState<File | null>(null)
  const [uploadStage, setUploadStage] = useState<string | null>(null)
  const [form, setForm] = useState<VerificationFormState>(() => createInitialForm(user?.username ?? ""))
  const [reviewFilter, setReviewFilter] = useState<VerificationStatus>("PENDING")
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewItems, setReviewItems] = useState<VerificationApplication[]>([])
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [credentialSummaries, setCredentialSummaries] = useState<Record<string, string>>({})
  const [reviewingIds, setReviewingIds] = useState<Set<string>>(new Set())

  const isReviewer =
    user?.role === "EMPLOYEE" ||
    user?.role === "MODERATOR" ||
    user?.role === "ADMIN" ||
    user?.role === "SUPER_ADMIN"
  const latestApplication = payload?.latestApplication ?? null
  const currentStatus = payload?.status.verificationStatus ?? user?.verificationStatus ?? "UNVERIFIED"
  const credentialSummary = payload?.status.verifiedCredentialSummary ?? user?.verifiedCredentialSummary
  const hasPendingApplication = latestApplication?.status === "PENDING"
  const selectedApplicant = applicantOptions.find((option) => option.value === form.applicantType) ?? applicantOptions[0]
  const SelectedApplicantIcon = selectedApplicant.icon

  const loadVerification = useCallback(async () => {
    if (!user) {
      return
    }

    setLoading(true)
    setError(null)
    try {
      const nextPayload = await apiFetch<VerificationMePayload>("/verification/me")
      setPayload(nextPayload)
    } catch (requestError) {
      setError(getUserFacingErrorMessage(requestError, "Unable to load verification status."))
    } finally {
      setLoading(false)
    }
  }, [user])

  const loadReviewQueue = useCallback(async () => {
    if (!isReviewer) {
      return
    }

    setReviewLoading(true)
    try {
      const nextPayload = await apiFetch<VerificationApplicationsPayload>(
        `/verification/applications?status=${encodeURIComponent(reviewFilter)}&limit=20`,
      )
      setReviewItems(nextPayload.items)
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "Unable to load verification applications."))
    } finally {
      setReviewLoading(false)
    }
  }, [isReviewer, reviewFilter])

  useEffect(() => {
    void loadVerification()
  }, [loadVerification])

  useEffect(() => {
    if (reviewOpen) {
      void loadReviewQueue()
    }
  }, [loadReviewQueue, reviewOpen])

  useEffect(() => {
    if (!user) {
      return
    }

    setForm((current) => ({
      ...current,
      fullName: current.fullName || user.username,
    }))
  }, [user])

  const canSubmit = useMemo(() => {
    if (!form.countryCode.trim() || !form.fullName.trim() || !documentFile) {
      return false
    }

    if (isLicensedApplicant(form.applicantType) && (!form.licenseNumber.trim() || !form.licensingAuthority.trim())) {
      return false
    }

    if (needsInstitution(form.applicantType) && !form.institutionName.trim()) {
      return false
    }

    return true
  }, [documentFile, form])

  function handleApplicantTypeChange(applicantType: VerificationApplicantType) {
    setForm((current) => ({
      ...current,
      applicantType,
      documentType: defaultDocumentTypeForApplicant(applicantType),
      documentLabel: defaultDocumentLabelForApplicant(applicantType),
    }))
  }

  function handleDocumentFileChange(event: ChangeEvent<HTMLInputElement>) {
    setDocumentFile(event.target.files?.[0] ?? null)
  }

  async function handleSubmitApplication() {
    if (!documentFile || !canSubmit) {
      toast.error("Complete the required verification fields.")
      return
    }

    setSubmitting(true)
    setUploadStage("Preparing document...")
    try {
      const documentUrl = await uploadMediaFile(documentFile, "DOCUMENT", {
        onStage: (stage) => setUploadStage(getMediaUploadStageLabel(stage)),
      })

      await apiFetch<{ application: VerificationApplication }>("/verification/applications", {
        method: "POST",
        body: {
          applicantType: form.applicantType,
          countryCode: form.countryCode.trim().toUpperCase(),
          fullName: form.fullName.trim(),
          profession: cleanText(form.profession),
          licenseNumber: cleanText(form.licenseNumber),
          licensingAuthority: cleanText(form.licensingAuthority),
          institutionName: cleanText(form.institutionName),
          institutionType: needsInstitution(form.applicantType) ? form.institutionType : undefined,
          authorityName: cleanText(form.authorityName),
          websiteUrl: cleanText(form.websiteUrl),
          studentId: cleanText(form.studentId),
          programName: cleanText(form.programName),
          expectedGraduationDate: cleanText(form.expectedGraduationDate),
          applicantNote: cleanText(form.applicantNote),
          documents: [
            {
              documentType: form.documentType,
              label: form.documentLabel.trim() || defaultDocumentLabelForApplicant(form.applicantType),
              url: documentUrl,
            },
          ],
        },
      })

      toast.success("Verification application submitted.")
      setApplicationOpen(false)
      setDocumentFile(null)
      setUploadStage(null)
      setForm(createInitialForm(user?.username ?? ""))
      await Promise.all([loadVerification(), refresh()])
    } catch (requestError) {
      if (isNetworkConnectionError(requestError)) {
        toast.error("Verification submission needs a live connection.")
      } else {
        toast.error(getUserFacingErrorMessage(requestError, "Unable to submit verification."))
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReviewApplication(application: VerificationApplication, status: Exclude<VerificationStatus, "UNVERIFIED" | "PENDING">) {
    setReviewingIds((current) => new Set(current).add(application.id))
    try {
      const payload = await apiFetch<{ application: VerificationApplication }>(`/verification/applications/${application.id}/review`, {
        method: "POST",
        body: {
          status,
          reviewerNote: cleanText(reviewNotes[application.id] ?? ""),
          verifiedCredentialSummary: cleanText(credentialSummaries[application.id] ?? ""),
        },
      })
      toast.success(`Application marked ${formatVerificationStatus(payload.application.status).toLowerCase()}.`)
      setReviewItems((current) =>
        payload.application.status === reviewFilter
          ? current.map((item) => (item.id === application.id ? payload.application : item))
          : current.filter((item) => item.id !== application.id),
      )
      setReviewNotes((current) => {
        const next = { ...current }
        delete next[application.id]
        return next
      })
      setCredentialSummaries((current) => {
        const next = { ...current }
        delete next[application.id]
        return next
      })
      await Promise.all([loadVerification(), refresh()])
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 400) {
        toast.error(getUserFacingErrorMessage(requestError, "Unable to review application."))
      } else {
        toast.error(getUserFacingErrorMessage(requestError, "Unable to review application."))
      }
    } finally {
      setReviewingIds((current) => {
        const next = new Set(current)
        next.delete(application.id)
        return next
      })
    }
  }

  if (!user) {
    return null
  }

  return (
    <>
      <Card className="border-primary/15 shadow-md">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
                Medical verification
              </CardTitle>
              <CardDescription>Verified identity and credential status.</CardDescription>
            </div>
            <VerificationBadge status={currentStatus} summary={credentialSummary} />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading verification status...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Account type</span>
                  <span className="text-right font-medium">{formatApplicantType(payload?.status.accountType ?? user.accountType)}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Verified on</span>
                  <span className="text-right font-medium">{formatDate(payload?.status.verifiedAt ?? user.verifiedAt)}</span>
                </div>
                {credentialSummary && (
                  <div className="rounded-lg bg-muted/50 p-3 text-muted-foreground">
                    {credentialSummary}
                  </div>
                )}
              </div>

              {latestApplication && <ApplicationSummary application={latestApplication} />}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="button" className="gap-2" onClick={() => setApplicationOpen(true)} disabled={hasPendingApplication || loading}>
              <FileUp className="h-4 w-4" aria-hidden="true" />
              {currentStatus === "APPROVED" ? "Update verification" : "Apply for verification"}
            </Button>
            {isReviewer && (
              <Button type="button" variant="outline" className="gap-2" onClick={() => setReviewOpen(true)}>
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                Review queue
              </Button>
            )}
          </div>
          {hasPendingApplication && (
            <div className="text-xs text-muted-foreground">A submitted application is currently under review.</div>
          )}
        </CardContent>
      </Card>

      <Dialog open={applicationOpen} onOpenChange={setApplicationOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Apply for verification</DialogTitle>
            <DialogDescription>Submit your credential details and one supporting document.</DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="verification-applicant-type">Applicant type</Label>
                <Select value={form.applicantType} onValueChange={(value) => handleApplicantTypeChange(value as VerificationApplicantType)}>
                  <SelectTrigger id="verification-applicant-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {applicantOptions.map((option) => {
                      const Icon = option.icon
                      return (
                        <SelectItem key={option.value} value={option.value}>
                          <Icon className="h-4 w-4" aria-hidden="true" />
                          {option.label}
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="verification-full-name">Full name</Label>
                <Input
                  id="verification-full-name"
                  value={form.fullName}
                  onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))}
                  autoComplete="name"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="verification-country">Country code</Label>
                <Input
                  id="verification-country"
                  value={form.countryCode}
                  onChange={(event) => setForm((current) => ({ ...current, countryCode: event.target.value.toUpperCase() }))}
                  placeholder="RW"
                  maxLength={3}
                  autoComplete="country"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="verification-profession">Profession</Label>
                <Input
                  id="verification-profession"
                  value={form.profession}
                  onChange={(event) => setForm((current) => ({ ...current, profession: event.target.value }))}
                  placeholder="Physician, pharmacist, nurse"
                />
              </div>

              {isLicensedApplicant(form.applicantType) && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="verification-license-number">License number</Label>
                    <Input
                      id="verification-license-number"
                      value={form.licenseNumber}
                      onChange={(event) => setForm((current) => ({ ...current, licenseNumber: event.target.value }))}
                    />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="verification-licensing-authority">Licensing authority</Label>
                    <Input
                      id="verification-licensing-authority"
                      value={form.licensingAuthority}
                      onChange={(event) => setForm((current) => ({ ...current, licensingAuthority: event.target.value }))}
                    />
                  </div>
                </>
              )}

              {needsInstitution(form.applicantType) && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="verification-institution-name">Institution</Label>
                    <Input
                      id="verification-institution-name"
                      value={form.institutionName}
                      onChange={(event) => setForm((current) => ({ ...current, institutionName: event.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="verification-institution-type">Institution type</Label>
                    <Select
                      value={form.institutionType}
                      onValueChange={(value) => setForm((current) => ({ ...current, institutionType: value as InstitutionType }))}
                    >
                      <SelectTrigger id="verification-institution-type" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {institutionTypeOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="verification-authority-name">Authority name</Label>
                    <Input
                      id="verification-authority-name"
                      value={form.authorityName}
                      onChange={(event) => setForm((current) => ({ ...current, authorityName: event.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="verification-website-url">Website</Label>
                    <Input
                      id="verification-website-url"
                      value={form.websiteUrl}
                      onChange={(event) => setForm((current) => ({ ...current, websiteUrl: event.target.value }))}
                      placeholder="https://example.org"
                      inputMode="url"
                    />
                  </div>
                </>
              )}

              {form.applicantType === "STUDENT" && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="verification-student-id">Student ID</Label>
                    <Input
                      id="verification-student-id"
                      value={form.studentId}
                      onChange={(event) => setForm((current) => ({ ...current, studentId: event.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="verification-program-name">Program</Label>
                    <Input
                      id="verification-program-name"
                      value={form.programName}
                      onChange={(event) => setForm((current) => ({ ...current, programName: event.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="verification-graduation-date">Expected graduation</Label>
                    <Input
                      id="verification-graduation-date"
                      type="date"
                      value={form.expectedGraduationDate}
                      onChange={(event) => setForm((current) => ({ ...current, expectedGraduationDate: event.target.value }))}
                    />
                  </div>
                </>
              )}
            </div>

            <div className="rounded-lg border p-3">
              <div className="mb-3 flex items-center gap-2 text-sm font-medium">
                <SelectedApplicantIcon className="h-4 w-4 text-primary" aria-hidden="true" />
                Supporting document
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="verification-document-type">Document type</Label>
                  <Select
                    value={form.documentType}
                    onValueChange={(value) => setForm((current) => ({ ...current, documentType: value as VerificationDocumentType }))}
                  >
                    <SelectTrigger id="verification-document-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {documentTypeOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="verification-document-label">Document label</Label>
                  <Input
                    id="verification-document-label"
                    value={form.documentLabel}
                    onChange={(event) => setForm((current) => ({ ...current, documentLabel: event.target.value }))}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="verification-document-file">File</Label>
                  <Input
                    id="verification-document-file"
                    type="file"
                    accept="image/*,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                    onChange={handleDocumentFileChange}
                  />
                  {documentFile && <div className="text-xs text-muted-foreground">{documentFile.name}</div>}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="verification-note">Applicant note</Label>
              <Textarea
                id="verification-note"
                rows={3}
                value={form.applicantNote}
                onChange={(event) => setForm((current) => ({ ...current, applicantNote: event.target.value }))}
              />
            </div>

            {uploadStage && <div className="text-sm text-muted-foreground">{uploadStage}</div>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setApplicationOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSubmitApplication()} disabled={!canSubmit || submitting}>
              {submitting ? "Submitting..." : "Submit application"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Verification review queue</DialogTitle>
            <DialogDescription>Review submitted clinician, student, and institution verification applications.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={reviewFilter} onValueChange={(value) => setReviewFilter(value as VerificationStatus)}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {reviewStatusOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" onClick={() => void loadReviewQueue()} disabled={reviewLoading}>
                {reviewLoading ? "Refreshing..." : "Refresh"}
              </Button>
            </div>

            {reviewLoading && reviewItems.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading applications...
              </div>
            ) : reviewItems.length === 0 ? (
              <div className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">No applications in this queue.</div>
            ) : (
              <div className="space-y-3">
                {reviewItems.map((application) => {
                  const reviewing = reviewingIds.has(application.id)
                  return (
                    <div key={application.id} className="rounded-lg border bg-background p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="font-semibold">@{application.user?.username ?? application.fullName}</div>
                            <VerificationBadge status={application.status} compact />
                          </div>
                          <div className="text-sm text-muted-foreground">
                            {formatApplicantType(application.applicantType)} · {application.countryCode} · submitted{" "}
                            {formatDate(application.submittedAt)}
                          </div>
                        </div>
                        <div className="text-right text-xs text-muted-foreground">{application.user?.email}</div>
                      </div>

                      <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                        <div>
                          <span className="text-muted-foreground">Full name:</span> {application.fullName}
                        </div>
                        {application.profession && (
                          <div>
                            <span className="text-muted-foreground">Profession:</span> {application.profession}
                          </div>
                        )}
                        {application.licenseNumber && (
                          <div>
                            <span className="text-muted-foreground">License:</span> {application.licenseNumber}
                          </div>
                        )}
                        {application.licensingAuthority && (
                          <div>
                            <span className="text-muted-foreground">Authority:</span> {application.licensingAuthority}
                          </div>
                        )}
                        {application.institutionName && (
                          <div>
                            <span className="text-muted-foreground">Institution:</span> {application.institutionName}
                          </div>
                        )}
                        {application.programName && (
                          <div>
                            <span className="text-muted-foreground">Program:</span> {application.programName}
                          </div>
                        )}
                      </div>

                      {application.applicantNote && (
                        <div className="mt-3 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
                          {application.applicantNote}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2">
                        {application.documents.map((document) => (
                          <a
                            key={document.id}
                            href={document.url}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-md border px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/10"
                          >
                            {document.label}
                          </a>
                        ))}
                      </div>

                      <div className="mt-4 grid gap-3">
                        <Input
                          value={credentialSummaries[application.id] ?? ""}
                          onChange={(event) =>
                            setCredentialSummaries((current) => ({ ...current, [application.id]: event.target.value }))
                          }
                          placeholder="Credential summary for approved profiles"
                        />
                        <Textarea
                          rows={2}
                          value={reviewNotes[application.id] ?? ""}
                          onChange={(event) => setReviewNotes((current) => ({ ...current, [application.id]: event.target.value }))}
                          placeholder="Reviewer note"
                        />
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleReviewApplication(application, "APPROVED")}
                          disabled={reviewing}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleReviewApplication(application, "NEEDS_MORE_INFO")}
                          disabled={reviewing}
                        >
                          Needs info
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() => void handleReviewApplication(application, "REJECTED")}
                          disabled={reviewing}
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
