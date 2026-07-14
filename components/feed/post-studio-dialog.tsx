"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Crop,
  ImagePlus,
  LoaderCircle,
  RefreshCcw,
  RotateCcw,
  RotateCw,
  Sparkles,
  Upload,
  X,
} from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Textarea } from "@/components/ui/textarea"
import { apiFetch } from "@/lib/api/client"
import { getMediaUploadStageLabel, uploadMediaFile } from "@/lib/api/upload-media"
import { applyImageAdjustmentsToFile, buildImageFilter, DEFAULT_IMAGE_ADJUSTMENTS, getVideoDuration, type ImageAdjustments } from "@/lib/media/editor"
import { describeUploadPolicy, getEffectiveFileType, validateUploadBasics, validateVideoDurationForPurpose } from "@/lib/media/upload-policy"
import { ASPECT_OPTIONS, MediaPreview, POST_FILTER_PRESETS, STUDIO_STEPS, StudioStepRail, VISIBILITY_META, VISIBILITY_OPTIONS, type StudioStep, type Visibility } from "./studio-shared"

const POST_DRAFT_KEY = "nb:feed:post-studio-draft"

export function PostStudioDialog({
  open,
  onOpenChange,
  user,
  onPublished,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: {
    username?: string | null
    profilePictureUrl?: string | null
  } | null
  onPublished: () => Promise<void> | void
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const [step, setStep] = useState<StudioStep>("select")
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [caption, setCaption] = useState("")
  const [visibility, setVisibility] = useState<Visibility>("PUBLIC")
  const [adjustments, setAdjustments] = useState<ImageAdjustments>(DEFAULT_IMAGE_ADJUSTMENTS)
  const [publishing, setPublishing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [publishStage, setPublishStage] = useState("")

  const filter = useMemo(() => buildImageFilter(adjustments), [adjustments])
  const visibilityMeta = VISIBILITY_META[visibility]
  const VisibilityIcon = visibilityMeta.icon

  useEffect(() => {
    const rawDraft = window.localStorage.getItem(POST_DRAFT_KEY)
    if (!rawDraft) {
      return
    }

    try {
      const draft = JSON.parse(rawDraft) as { caption?: string; visibility?: Visibility; adjustments?: ImageAdjustments }
      setCaption(draft.caption ?? "")
      setVisibility(draft.visibility ?? "PUBLIC")
      setAdjustments(draft.adjustments ?? DEFAULT_IMAGE_ADJUSTMENTS)
    } catch {
      window.localStorage.removeItem(POST_DRAFT_KEY)
    }
  }, [])

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }

    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  function resetStudio() {
    setStep("select")
    setFile(null)
    setPreviewUrl(null)
    setPublishing(false)
    setProgress(0)
    setPublishStage("")
  }

  async function handleFileSelection(fileList: FileList | null) {
    const nextFile = fileList?.[0]
    if (!nextFile) {
      return
    }

    const fileType = getEffectiveFileType(nextFile)
    if (!fileType.startsWith("image/") && !fileType.startsWith("video/")) {
      toast.error("Posts accept images and videos only.")
      return
    }

    try {
      validateUploadBasics(nextFile, "POST")
      if (fileType.startsWith("video/")) {
        const duration = await getVideoDuration(nextFile).catch(() => null)
        if (typeof duration === "number" && duration > 0) {
          validateVideoDurationForPurpose(duration, "POST")
        } else {
          toast.info("This video could not be preview-checked here. NotsipBook will verify it during upload.")
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "This file cannot be used for a post.")
      return
    }

    setFile(nextFile)
    setAdjustments((current) => ({
      ...current,
      aspect: fileType.startsWith("video/") ? "landscape" : current.aspect,
    }))
    setStep("edit")
  }

  function nextStep() {
    const currentIndex = STUDIO_STEPS.findIndex((entry) => entry.id === step)
    setStep(STUDIO_STEPS[Math.min(currentIndex + 1, STUDIO_STEPS.length - 1)]!.id)
  }

  function previousStep() {
    const currentIndex = STUDIO_STEPS.findIndex((entry) => entry.id === step)
    setStep(STUDIO_STEPS[Math.max(currentIndex - 1, 0)]!.id)
  }

  function saveDraft() {
    window.localStorage.setItem(
      POST_DRAFT_KEY,
      JSON.stringify({
        caption,
        visibility,
        adjustments,
      }),
    )
    toast.success("Post draft saved on this device.")
  }

  async function publishPost() {
    if (!caption.trim() && !file) {
      toast.error("Add media or a caption before publishing.")
      return
    }

    setPublishing(true)
    setProgress(18)
    setPublishStage(file ? "Preparing media..." : "Publishing post...")

    try {
      let mediaUrl: string | undefined
      let mediaType: "TEXT" | "IMAGE" | "VIDEO" = "TEXT"

      if (file) {
        let uploadFile = file
        const fileType = getEffectiveFileType(file)
        mediaType = fileType.startsWith("video/") ? "VIDEO" : "IMAGE"

        if (fileType.startsWith("image/")) {
          uploadFile = await applyImageAdjustmentsToFile(file, adjustments)
        }

        setProgress(56)
        mediaUrl = await uploadMediaFile(uploadFile, "POST", {
          onStage: (stage) => setPublishStage(getMediaUploadStageLabel(stage)),
        })
      }

      setProgress(82)
      setPublishStage("Publishing post...")
      await apiFetch("/posts", {
        method: "POST",
        body: {
          caption,
          mediaUrl,
          mediaType,
          visibility,
        },
      })

      setProgress(100)
      setPublishStage("Post published.")
      toast.success("Post published.")
      onOpenChange(false)
      resetStudio()
      await onPublished()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to publish this post.")
    } finally {
      setPublishing(false)
      setPublishStage("")
      setTimeout(() => setProgress(0), 200)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen)
        if (!nextOpen) {
          resetStudio()
        }
      }}
    >
      <DialogContent className="h-[100dvh] w-screen max-w-none overflow-y-auto rounded-none border-0 bg-background p-0 sm:max-w-none">
        <div className="flex min-h-[100dvh] flex-col">
          <input
            ref={inputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={(event) => {
              void handleFileSelection(event.target.files)
              event.target.value = ""
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*,video/*"
            capture="environment"
            className="hidden"
            onChange={(event) => {
              void handleFileSelection(event.target.files)
              event.target.value = ""
            }}
          />

          <div className="border-b px-4 py-4 sm:px-6">
            <DialogHeader>
              <DialogTitle>Create post</DialogTitle>
              <DialogDescription>
                Move through selection, editing, details, and preview before publishing the post to your feed.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4">
              <StudioStepRail currentStep={step} onChange={setStep} />
            </div>
          </div>

          <div className="flex-1 space-y-6 px-4 py-5 sm:px-6">
            {step === "select" && (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_22rem]">
                <Card
                  className="flex min-h-[24rem] flex-col items-center justify-center rounded-[2rem] border-dashed bg-muted/20 p-8 text-center"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault()
                    void handleFileSelection(event.dataTransfer.files)
                  }}
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Upload className="h-8 w-8" />
                  </div>
                  <div className="mt-6 text-2xl font-semibold">Drop an image or video here</div>
                  <div className="mt-2 max-w-md text-sm leading-7 text-muted-foreground">
                    Choose the primary media for this post or continue with a text-only update. Camera capture stays available for mobile browsers that support it.
                  </div>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <Button className="gap-2" onClick={() => inputRef.current?.click()}>
                      <ImagePlus className="h-4 w-4" />
                      Choose media
                    </Button>
                    <Button variant="outline" className="gap-2" onClick={() => cameraInputRef.current?.click()}>
                      <Camera className="h-4 w-4" />
                      Use camera
                    </Button>
                    <Button variant="secondary" onClick={() => setStep("details")}>
                      Text-only post
                    </Button>
                  </div>
                </Card>

                <Card className="space-y-4 rounded-[2rem] p-5">
                  <div>
                    <div className="font-semibold">Selection summary</div>
                    <div className="mt-1 text-sm text-muted-foreground">
                      Keep the flow simple: one primary asset, caption, preview, publish.
                    </div>
                  </div>
                  <div className="rounded-2xl border bg-muted/40 p-4">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Primary asset</div>
                    <div className="mt-2 text-sm font-medium">{file ? file.name : "Text-only"}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {file ? `${Math.max(file.size / 1024 / 1024, 0.01).toFixed(2)} MB` : "You can publish without media."}
                    </div>
                  </div>
                  <div className="rounded-2xl border bg-muted/40 p-4 text-sm text-muted-foreground">
                    Posts support images or videos. {describeUploadPolicy("POST")}.
                  </div>
                  <div className="rounded-2xl border bg-muted/40 p-4 text-sm text-muted-foreground">
                    Once selected, the next step gives you image filters, crop presets, and rotation tools before you write the caption.
                  </div>
                </Card>
              </div>
            )}

            {step === "edit" && (
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_24rem]">
                <MediaPreview
                  file={file}
                  previewUrl={previewUrl}
                  filter={file && getEffectiveFileType(file).startsWith("image/") ? filter : undefined}
                  aspect={adjustments.aspect}
                  rotation={adjustments.rotation}
                  fit="contain"
                  className="min-h-[28rem]"
                />

                <Card className="space-y-5 rounded-[2rem] p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold">Editing controls</div>
                      <div className="text-sm text-muted-foreground">Crop, rotate, and adjust the visual tone.</div>
                    </div>
                    <Button variant="ghost" size="sm" className="gap-2" onClick={() => setAdjustments(DEFAULT_IMAGE_ADJUSTMENTS)}>
                      <RefreshCcw className="h-4 w-4" />
                      Reset
                    </Button>
                  </div>

                  {!file ? (
                    <div className="rounded-2xl border bg-muted/40 p-5 text-sm text-muted-foreground">
                      Text-only posts skip the editing canvas. Move forward to details whenever you are ready.
                    </div>
                  ) : getEffectiveFileType(file).startsWith("image/") ? (
                    <>
                      <div className="space-y-2">
                        <div className="text-sm font-semibold">Filters</div>
                        <div className="grid grid-cols-2 gap-2">
                          {POST_FILTER_PRESETS.map((preset) => (
                            <Button
                              key={preset.id}
                              variant={buildImageFilter(preset.adjustments) === filter ? "default" : "outline"}
                              className="justify-start"
                              onClick={() =>
                                setAdjustments((current) => ({
                                  ...current,
                                  brightness: preset.adjustments.brightness,
                                  contrast: preset.adjustments.contrast,
                                  saturation: preset.adjustments.saturation,
                                  sepia: preset.adjustments.sepia,
                                }))
                              }
                            >
                              {preset.label}
                            </Button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-4">
                        {[
                          ["Brightness", "brightness", adjustments.brightness, 70, 140],
                          ["Contrast", "contrast", adjustments.contrast, 70, 140],
                          ["Saturation", "saturation", adjustments.saturation, 0, 150],
                          ["Warmth", "sepia", adjustments.sepia, 0, 60],
                        ].map(([label, key, value, min, max]) => (
                          <div key={key} className="space-y-2">
                            <div className="flex items-center justify-between text-sm">
                              <span>{label}</span>
                              <span className="text-muted-foreground">{value}</span>
                            </div>
                            <Slider
                              value={[Number(value)]}
                              min={Number(min)}
                              max={Number(max)}
                              step={1}
                              onValueChange={([next]) =>
                                setAdjustments((current) => ({
                                  ...current,
                                  [key]: next,
                                }))
                              }
                            />
                          </div>
                        ))}
                      </div>

                      <div className="space-y-2">
                        <div className="text-sm font-semibold">Crop preset</div>
                        <div className="grid grid-cols-2 gap-2">
                          {ASPECT_OPTIONS.map((option) => (
                            <Button
                              key={option.value}
                              variant={adjustments.aspect === option.value ? "default" : "outline"}
                              onClick={() =>
                                setAdjustments((current) => ({
                                  ...current,
                                  aspect: option.value,
                                }))
                              }
                            >
                              <Crop className="mr-2 h-4 w-4" />
                              {option.label}
                            </Button>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-2xl border bg-muted/40 p-5 text-sm text-muted-foreground">
                      Video posts skip photo filters, but you can still control the framing and preview before publishing.
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      className="gap-2"
                      onClick={() => setAdjustments((current) => ({ ...current, rotation: current.rotation - 90 }))}
                    >
                      <RotateCcw className="h-4 w-4" />
                      Rotate left
                    </Button>
                    <Button
                      variant="outline"
                      className="gap-2"
                      onClick={() => setAdjustments((current) => ({ ...current, rotation: current.rotation + 90 }))}
                    >
                      <RotateCw className="h-4 w-4" />
                      Rotate right
                    </Button>
                  </div>
                </Card>
              </div>
            )}

            {step === "details" && (
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_22rem]">
                <Card className="space-y-5 rounded-[2rem] p-5">
                  <div className="space-y-2">
                    <Label htmlFor="post-caption">Caption</Label>
                    <Textarea
                      id="post-caption"
                      rows={10}
                      maxLength={2200}
                      value={caption}
                      onChange={(event) => setCaption(event.target.value)}
                      placeholder="Write a caption, add hashtags, mention friends, or explain what people should notice first..."
                    />
                    <div className="text-right text-xs text-muted-foreground">{caption.length}/2200</div>
                  </div>

                  <div className="space-y-2">
                    <Label>Audience</Label>
                    <Select value={visibility} onValueChange={(value) => setVisibility(value as Visibility)}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Choose who can see this post" />
                      </SelectTrigger>
                      <SelectContent>
                        {VISIBILITY_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="text-xs text-muted-foreground">
                      {VISIBILITY_OPTIONS.find((option) => option.value === visibility)?.description}
                    </div>
                  </div>
                </Card>

                <Card className="space-y-4 rounded-[2rem] p-5">
                  <div className="font-semibold">Publishing summary</div>
                  <div className="rounded-2xl border bg-muted/40 p-4">
                    <div className="flex items-center gap-2 text-sm">
                      <VisibilityIcon className="h-4 w-4" />
                      {visibilityMeta.label}
                    </div>
                    <div className="mt-3 text-xs uppercase tracking-wide text-muted-foreground">Media</div>
                    <div className="mt-1 text-sm">{file ? file.name : "Text-only post"}</div>
                  </div>
                  <Button variant="outline" className="gap-2" onClick={saveDraft}>
                    <Sparkles className="h-4 w-4" />
                    Save draft on this device
                  </Button>
                </Card>
              </div>
            )}

            {step === "preview" && (
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_22rem]">
                <Card className="overflow-hidden rounded-[2rem]">
                  <div className="border-b px-5 py-4">
                    <div className="text-sm font-semibold">Feed preview</div>
                    <div className="text-xs text-muted-foreground">This is how the post is presented in the feed.</div>
                  </div>
                  <div className="space-y-4 p-5">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-11 w-11">
                        <AvatarImage src={user?.profilePictureUrl ?? undefined} />
                        <AvatarFallback>{user?.username?.slice(0, 2).toUpperCase() ?? "NB"}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="truncate font-semibold">@{user?.username}</div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <VisibilityIcon className="h-3.5 w-3.5" />
                          {visibilityMeta.label}
                        </div>
                      </div>
                    </div>

                    {file ? (
                      <MediaPreview
                        file={file}
                        previewUrl={previewUrl}
                        filter={getEffectiveFileType(file).startsWith("image/") ? filter : undefined}
                        aspect={adjustments.aspect}
                        rotation={adjustments.rotation}
                        fit="cover"
                      />
                    ) : (
                      <div className="rounded-[2rem] border bg-muted/40 px-6 py-20 text-center text-muted-foreground">
                        Text-only post
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="text-sm leading-7 text-foreground/90">{caption || "Your caption preview appears here."}</div>
                      <div className="text-xs text-muted-foreground">Ready to publish to the feed.</div>
                    </div>
                  </div>
                </Card>

                <Card className="space-y-4 rounded-[2rem] p-5">
                  <div className="font-semibold">Ready to publish</div>
                  <div className="rounded-2xl border bg-muted/40 p-4 text-sm text-muted-foreground">
                    The edited image transformations are applied before upload. Video posts keep the chosen framing and caption preview from this studio.
                  </div>
                  {publishing && (
                    <div className="space-y-2">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                          {publishStage || "Publishing your post..."}
                        </div>
                      <Progress value={progress} />
                    </div>
                  )}
                </Card>
              </div>
            )}
          </div>

          <div className="border-t px-4 py-4 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-muted-foreground">
                {step === "select"
                  ? "Selection starts the post studio."
                  : step === "edit"
                    ? "Fine-tune the asset before writing the caption."
                    : step === "details"
                      ? "Set the voice and audience of the post."
                      : "Preview the final result before publishing."}
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button variant="outline" className="gap-2" onClick={() => onOpenChange(false)}>
                  <X className="h-4 w-4" />
                  Cancel
                </Button>
                <Button variant="outline" className="gap-2" disabled={step === "select"} onClick={previousStep}>
                  <ChevronLeft className="h-4 w-4" />
                  Back
                </Button>
                {step !== "preview" ? (
                  <Button className="gap-2" onClick={nextStep}>
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button className="gap-2" disabled={publishing} onClick={() => void publishPost()}>
                    {publishing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    Publish post
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
