"use client"

import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  LoaderCircle,
  Music2,
  Scissors,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Textarea } from "@/components/ui/textarea"
import { apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { getMediaUploadStageLabel, uploadMediaFile } from "@/lib/api/upload-media"
import { formatDuration, generateVideoThumbnail, getVideoDuration } from "@/lib/media/editor"
import { describeUploadPolicy, getEffectiveFileType, validateUploadBasics, validateVideoDurationForPurpose } from "@/lib/media/upload-policy"
import { REEL_SPEED_OPTIONS, STUDIO_STEPS, StudioStepRail, VISIBILITY_META, VISIBILITY_OPTIONS, type StudioStep, type Visibility } from "./studio-shared"

const REEL_DRAFT_KEY = "nb:feed:reel-studio-draft"

export function ReelStudioDialog({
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
  const editorVideoRef = useRef<HTMLVideoElement | null>(null)
  const [step, setStep] = useState<StudioStep>("select")
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [caption, setCaption] = useState("")
  const [music, setMusic] = useState("")
  const [visibility, setVisibility] = useState<Visibility>("PUBLIC")
  const [publishing, setPublishing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [publishStage, setPublishStage] = useState("")
  const [duration, setDuration] = useState(0)
  const [trimRange, setTrimRange] = useState<[number, number]>([0, 15])
  const [playbackSpeed, setPlaybackSpeed] = useState(1)
  const [muted, setMuted] = useState(false)
  const [coverTime, setCoverTime] = useState(0)
  const [coverPreview, setCoverPreview] = useState<string | null>(null)

  const visibilityMeta = VISIBILITY_META[visibility]
  const VisibilityIcon = visibilityMeta.icon

  useEffect(() => {
    const rawDraft = window.localStorage.getItem(REEL_DRAFT_KEY)
    if (!rawDraft) {
      return
    }

    try {
      const draft = JSON.parse(rawDraft) as {
        caption?: string
        music?: string
        visibility?: Visibility
        playbackSpeed?: number
        muted?: boolean
        coverTime?: number
      }
      setCaption(draft.caption ?? "")
      setMusic(draft.music ?? "")
      setVisibility(draft.visibility ?? "PUBLIC")
      setPlaybackSpeed(draft.playbackSpeed ?? 1)
      setMuted(Boolean(draft.muted))
      setCoverTime(draft.coverTime ?? 0)
    } catch {
      window.localStorage.removeItem(REEL_DRAFT_KEY)
    }
  }, [])

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      setDuration(0)
      setTrimRange([0, 15])
      setCoverPreview(null)
      return
    }

    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)

    void getVideoDuration(file)
      .then((nextDuration) => {
        const safeDuration = Math.max(nextDuration, 1)
        setDuration(safeDuration)
        setTrimRange([0, Math.min(safeDuration, 30)])
        setCoverTime(Math.min(1, safeDuration))
      })
      .catch(() => {
        setDuration(0)
        setTrimRange([0, 15])
      })

    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  useEffect(() => {
    if (!file) {
      setCoverPreview(null)
      return
    }

    let cancelled = false

    void generateVideoThumbnail(file, coverTime)
      .then((thumbnail) => {
        if (!cancelled) {
          setCoverPreview(thumbnail)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCoverPreview(null)
        }
      })

    return () => {
      cancelled = true
    }
  }, [coverTime, file])

  useEffect(() => {
    const video = editorVideoRef.current
    if (!video || !previewUrl) {
      return
    }

    const [trimStart, trimEnd] = trimRange
    const safeStart = Math.max(trimStart, 0)
    const safeEnd = Math.max(trimEnd, safeStart + 0.1)

    const syncPlayback = () => {
      video.playbackRate = playbackSpeed
      video.muted = muted
    }

    const resetToTrimStart = () => {
      if (Math.abs(video.currentTime - safeStart) > 0.3) {
        video.currentTime = safeStart
      }
      void video.play().catch(() => undefined)
    }

    const handleLoadedMetadata = () => {
      syncPlayback()
      resetToTrimStart()
    }

    const handleTimeUpdate = () => {
      if (video.currentTime >= safeEnd) {
        video.currentTime = safeStart
        void video.play().catch(() => undefined)
      }
    }

    syncPlayback()
    video.addEventListener("loadedmetadata", handleLoadedMetadata)
    video.addEventListener("timeupdate", handleTimeUpdate)
    resetToTrimStart()

    return () => {
      video.removeEventListener("loadedmetadata", handleLoadedMetadata)
      video.removeEventListener("timeupdate", handleTimeUpdate)
    }
  }, [muted, playbackSpeed, previewUrl, trimRange])

  function resetStudio() {
    setStep("select")
    setFile(null)
    setPreviewUrl(null)
    setPublishing(false)
    setProgress(0)
    setPublishStage("")
    setDuration(0)
    setTrimRange([0, 15])
    setCoverPreview(null)
  }

  async function handleFileSelection(fileList: FileList | null) {
    const nextFile = fileList?.[0]
    if (!nextFile) {
      return
    }

    if (!getEffectiveFileType(nextFile).startsWith("video/")) {
      toast.error("Reels require a video clip.")
      return
    }

    try {
      validateUploadBasics(nextFile, "REEL")
      const duration = await getVideoDuration(nextFile).catch(() => null)
      if (typeof duration === "number" && duration > 0) {
        validateVideoDurationForPurpose(duration, "REEL")
      } else {
        toast.info("This video could not be preview-checked here. NotsipBook will verify it during upload.")
      }
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "This file cannot be used as a reel."))
      return
    }

    setFile(nextFile)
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
      REEL_DRAFT_KEY,
      JSON.stringify({
        caption,
        music,
        visibility,
        playbackSpeed,
        muted,
        coverTime,
      }),
    )
    toast.success("Reel draft saved on this device.")
  }

  async function publishReel() {
    if (!file) {
      toast.error("Select a video before publishing a reel.")
      return
    }

    setPublishing(true)
    setProgress(18)
    setPublishStage("Preparing reel...")

    try {
      const videoUrl = await uploadMediaFile(file, "REEL", {
        onStage: (stage) => setPublishStage(getMediaUploadStageLabel(stage)),
      })
      setProgress(78)
      setPublishStage("Publishing reel...")
      await apiFetch("/reels", {
        method: "POST",
        body: {
          videoUrl,
          caption,
          music: music || undefined,
          visibility,
        },
      })

      setProgress(100)
      setPublishStage("Reel published.")
      toast.success("Reel published.")
      onOpenChange(false)
      resetStudio()
      await onPublished()
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to publish this reel."))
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
            accept="video/*"
            className="hidden"
            onChange={(event) => {
              void handleFileSelection(event.target.files)
              event.target.value = ""
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="video/*"
            capture="environment"
            className="hidden"
            onChange={(event) => {
              void handleFileSelection(event.target.files)
              event.target.value = ""
            }}
          />

          <div className="border-b px-4 py-4 sm:px-6">
            <DialogHeader>
              <DialogTitle>Create reel</DialogTitle>
              <DialogDescription>
                Build a vertical video with trim markers, cover selection, playback controls, and a final reel preview.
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
                    <Film className="h-8 w-8" />
                  </div>
                  <div className="mt-6 text-2xl font-semibold">Drop a reel clip here</div>
                  <div className="mt-2 max-w-md text-sm leading-7 text-muted-foreground">
                    Choose a vertical video from the gallery or capture one right now. HTTPS keeps camera and microphone access available for compatible mobile browsers.
                  </div>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <Button className="gap-2" onClick={() => inputRef.current?.click()}>
                      <Film className="h-4 w-4" />
                      Choose video
                    </Button>
                    <Button variant="outline" className="gap-2" onClick={() => cameraInputRef.current?.click()}>
                      <Camera className="h-4 w-4" />
                      Capture clip
                    </Button>
                  </div>
                </Card>

                <Card className="space-y-4 rounded-[2rem] p-5">
                  <div>
                    <div className="font-semibold">Selection summary</div>
                    <div className="mt-1 text-sm text-muted-foreground">
                      One reel clip, a cleaner editor, and a real preview before publishing.
                    </div>
                  </div>
                  <div className="rounded-2xl border bg-muted/40 p-4">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Source clip</div>
                    <div className="mt-2 text-sm font-medium">{file ? file.name : "No video selected yet"}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {file ? `${Math.max(file.size / 1024 / 1024, 0.01).toFixed(2)} MB` : "Use the gallery or camera to start."}
                    </div>
                  </div>
                  <div className="rounded-2xl border bg-muted/40 p-4 text-sm text-muted-foreground">
                    Reels are optimized for vertical video. {describeUploadPolicy("REEL")}.
                  </div>
                  <div className="rounded-2xl border bg-muted/40 p-4 text-sm text-muted-foreground">
                    The next step unlocks trim handles, playback speed, mute controls, and a cover frame selector.
                  </div>
                </Card>
              </div>
            )}

            {step === "edit" && (
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_24rem]">
                <Card className="overflow-hidden rounded-[2rem] bg-black p-0">
                  {previewUrl ? (
                    <video ref={editorVideoRef} src={previewUrl} className="aspect-[9/16] w-full object-contain" autoPlay playsInline muted={muted} />
                  ) : (
                    <div className="flex aspect-[9/16] items-center justify-center px-6 text-center text-sm text-white/70">
                      Select a reel clip to start editing.
                    </div>
                  )}
                </Card>

                <Card className="space-y-5 rounded-[2rem] p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold">Reel editor</div>
                      <div className="text-sm text-muted-foreground">Trim, cover, sound, and motion controls.</div>
                    </div>
                    <Badge variant="secondary">{duration ? formatDuration(duration) : "0:00"}</Badge>
                  </div>

                  {!file ? (
                    <div className="rounded-2xl border bg-muted/40 p-5 text-sm text-muted-foreground">
                      Choose a clip first to unlock the reel controls.
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-semibold">Clip trim</span>
                          <span className="text-muted-foreground">
                            {formatDuration(trimRange[0])} - {formatDuration(trimRange[1])}
                          </span>
                        </div>
                        <Slider
                          value={trimRange}
                          min={0}
                          max={Math.max(duration, 1)}
                          step={0.1}
                          onValueChange={(value) => {
                            if (value.length === 2) {
                              setTrimRange([value[0]!, Math.max(value[1]!, value[0]! + 0.1)])
                            }
                          }}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-semibold">Cover frame</span>
                          <span className="text-muted-foreground">{formatDuration(coverTime)}</span>
                        </div>
                        <Slider
                          value={[coverTime]}
                          min={0}
                          max={Math.max(duration, 1)}
                          step={0.1}
                          onValueChange={([next]) => setCoverTime(next ?? 0)}
                        />
                        <div className="overflow-hidden rounded-2xl border bg-muted/40">
                          {coverPreview ? (
                            <img src={coverPreview} alt="Selected reel cover frame" className="aspect-[9/16] w-full object-cover" />
                          ) : (
                            <div className="flex aspect-[9/16] items-center justify-center text-sm text-muted-foreground">
                              Cover preview unavailable
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-sm font-semibold">Playback speed</div>
                        <div className="grid grid-cols-4 gap-2">
                          {REEL_SPEED_OPTIONS.map((option) => (
                            <Button
                              key={option}
                              variant={playbackSpeed === option ? "default" : "outline"}
                              onClick={() => setPlaybackSpeed(option)}
                            >
                              {option}x
                            </Button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <Button variant={muted ? "default" : "outline"} className="gap-2" onClick={() => setMuted((current) => !current)}>
                          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                          {muted ? "Muted" : "Audio on"}
                        </Button>
                        <Button
                          variant="outline"
                          className="gap-2"
                          onClick={() => {
                            const video = editorVideoRef.current
                            if (!video) {
                              return
                            }
                            video.currentTime = trimRange[0]
                            void video.play().catch(() => undefined)
                          }}
                        >
                          <Scissors className="h-4 w-4" />
                          Replay trim
                        </Button>
                      </div>
                    </>
                  )}
                </Card>
              </div>
            )}

            {step === "details" && (
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_22rem]">
                <Card className="space-y-5 rounded-[2rem] p-5">
                  <div className="space-y-2">
                    <Label htmlFor="reel-caption">Caption</Label>
                    <Textarea
                      id="reel-caption"
                      rows={8}
                      maxLength={2200}
                      value={caption}
                      onChange={(event) => setCaption(event.target.value)}
                      placeholder="Write the hook, describe the reel, and add mentions or hashtags..."
                    />
                    <div className="text-right text-xs text-muted-foreground">{caption.length}/2200</div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="reel-music">Audio label</Label>
                    <Input
                      id="reel-music"
                      maxLength={120}
                      value={music}
                      onChange={(event) => setMusic(event.target.value)}
                      placeholder="Original audio, track title, or soundtrack note"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Audience</Label>
                    <Select value={visibility} onValueChange={(value) => setVisibility(value as Visibility)}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Choose who can see this reel" />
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
                    <div className="mt-3 text-xs uppercase tracking-wide text-muted-foreground">Playback</div>
                    <div className="mt-1 text-sm">
                      {playbackSpeed}x speed · {muted ? "Muted" : "Audio on"}
                    </div>
                    <div className="mt-3 text-xs uppercase tracking-wide text-muted-foreground">Clip</div>
                    <div className="mt-1 text-sm">
                      {formatDuration(trimRange[0])} - {formatDuration(trimRange[1])}
                    </div>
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
                <Card className="overflow-hidden rounded-[2rem] bg-black p-0">
                  <div className="border-b border-white/10 px-5 py-4 text-white">
                    <div className="text-sm font-semibold">Reel preview</div>
                    <div className="text-xs text-white/60">This is how the reel is presented before publishing.</div>
                  </div>
                  <div className="space-y-4 p-5">
                    <div className="flex items-center gap-3 text-white">
                      <Avatar className="h-11 w-11 border border-white/10">
                        <AvatarImage src={user?.profilePictureUrl ?? undefined} />
                        <AvatarFallback>{user?.username?.slice(0, 2).toUpperCase() ?? "NB"}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="truncate font-semibold">@{user?.username}</div>
                        <div className="flex items-center gap-2 text-xs text-white/60">
                          <Music2 className="h-3.5 w-3.5" />
                          {music || "Original audio"}
                        </div>
                      </div>
                    </div>

                    {previewUrl ? (
                      <video src={previewUrl} className="aspect-[9/16] w-full rounded-[1.75rem] object-contain" controls loop muted={muted} playsInline />
                    ) : (
                      <div className="flex aspect-[9/16] items-center justify-center rounded-[1.75rem] border border-white/10 text-sm text-white/60">
                        Select a video to preview the reel.
                      </div>
                    )}

                    <div className="space-y-2 text-white">
                      <div className="text-sm leading-7 text-white/90">{caption || "Your reel caption preview appears here."}</div>
                      <div className="text-xs text-white/60">
                        Trim {formatDuration(trimRange[0])} - {formatDuration(trimRange[1])} · {playbackSpeed}x
                      </div>
                    </div>
                  </div>
                </Card>

                <Card className="space-y-4 rounded-[2rem] p-5">
                  <div className="font-semibold">Ready to publish</div>
                  <div className="rounded-2xl border bg-muted/40 p-4 text-sm text-muted-foreground">
                    Cover frame, caption, soundtrack label, and reel preview are all set. Publish to switch the Feed tab directly to reels.
                  </div>
                  {publishing && (
                    <div className="space-y-2">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                          {publishStage || "Publishing your reel..."}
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
                  ? "Selection starts the reel studio."
                  : step === "edit"
                    ? "Tune the clip before you write the reel details."
                    : step === "details"
                      ? "Set the caption, soundtrack label, and audience."
                      : "Preview the reel exactly before publishing."}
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
                  <Button className="gap-2" onClick={nextStep} disabled={step === "select" && !file}>
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button className="gap-2" disabled={publishing} onClick={() => void publishReel()}>
                    {publishing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    Publish reel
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
