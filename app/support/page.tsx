"use client"

import { useCallback, useEffect, useState, type FormEvent } from "react"
import Link from "next/link"
import { ArrowLeft, LifeBuoy, MessageCircle, Plus, Send } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/providers/auth-provider"
import { apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

type Message = { id: string; body: string; createdAt: string; author: { id: string; username: string; role: string } }
type Ticket = {
  id: string; reference: string; subject: string; description: string; category: string
  status: "OPEN" | "IN_PROGRESS" | "WAITING_CUSTOMER" | "RESOLVED" | "CLOSED"
  createdAt: string; updatedAt: string; messages: Message[]
}
const statusLabel: Record<Ticket["status"], string> = {
  OPEN: "Open", IN_PROGRESS: "In progress", WAITING_CUSTOMER: "Waiting for you", RESOLVED: "Resolved", CLOSED: "Closed",
}
const dateLabel = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))

export default function SupportPage() {
  const { authenticated, sessionResolved } = useAuth()
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [sending, setSending] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [subject, setSubject] = useState("")
  const [category, setCategory] = useState("General")
  const [description, setDescription] = useState("")
  const [reply, setReply] = useState("")

  const loadTickets = useCallback(async (preferredId?: string | null) => {
    if (!authenticated) return
    setLoading(true)
    try {
      const result = await apiFetch<{ items: Ticket[] }>("/support/tickets?limit=50")
      setTickets(result.items)
      setSelectedId(current => {
        const wanted = preferredId ?? current
        return result.items.some(ticket => ticket.id === wanted) ? wanted : result.items[0]?.id ?? null
      })
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to load your support requests."))
    } finally { setLoading(false) }
  }, [authenticated])

  useEffect(() => {
    if (sessionResolved && authenticated) void loadTickets(null)
    else if (sessionResolved) setLoading(false)
  }, [sessionResolved, authenticated, loadTickets])

  const selected = tickets.find(ticket => ticket.id === selectedId) ?? null

  async function createTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreating(true)
    try {
      const result = await apiFetch<{ ticket: Ticket }>("/support/tickets", { method: "POST", body: { subject, category, description } })
      toast.success("Support request sent.")
      setSubject(""); setCategory("General"); setDescription(""); setShowForm(false)
      await loadTickets(result.ticket.id)
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Your support request could not be sent."))
    } finally { setCreating(false) }
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || !reply.trim()) return
    setSending(true)
    try {
      await apiFetch(`/support/tickets/${selected.id}/messages`, { method: "POST", body: { body: reply.trim() } })
      setReply("")
      await loadTickets(selected.id)
      toast.success("Reply sent.")
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Your reply could not be sent."))
    } finally { setSending(false) }
  }

  if (!sessionResolved || (loading && authenticated)) return <main className="mx-auto max-w-5xl p-5 text-sm text-muted-foreground">Loading support…</main>
  if (!authenticated) return (
    <main className="mx-auto max-w-xl space-y-4 p-5">
      <Button asChild variant="ghost"><Link href="/"><ArrowLeft className="mr-2 h-4 w-4" /> Back to NotsipBook</Link></Button>
      <section className="rounded-2xl border p-6"><LifeBuoy className="mb-3 h-8 w-8" /><h1 className="text-xl font-semibold">Help & support</h1><p className="mt-2 text-sm text-muted-foreground">Sign in to submit a support request and track replies.</p><Button asChild className="mt-4"><Link href="/">Sign in</Link></Button></section>
    </main>
  )

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 p-4 pb-10 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div><Button asChild variant="ghost" size="sm" className="-ml-3 mb-2"><Link href="/"><ArrowLeft className="mr-2 h-4 w-4" /> Back to NotsipBook</Link></Button><h1 className="flex items-center gap-2 text-2xl font-semibold"><LifeBuoy className="h-6 w-6" /> Help & support</h1><p className="mt-1 text-sm text-muted-foreground">Contact the team and follow your requests.</p></div>
        <Button onClick={() => setShowForm(value => !value)}><Plus className="mr-2 h-4 w-4" /> New request</Button>
      </div>
      {showForm && <form onSubmit={createTicket} className="space-y-4 rounded-2xl border p-4 sm:p-5">
        <h2 className="font-semibold">Create a support request</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">Subject<Input required minLength={3} maxLength={180} value={subject} onChange={event => setSubject(event.target.value)} placeholder="What do you need help with?" /></label>
          <label className="space-y-1 text-sm">Category<select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={category} onChange={event => setCategory(event.target.value)}><option>General</option><option>Account access</option><option>Verification</option><option>Messages and calls</option><option>Posts and uploads</option><option>Privacy or safety</option><option>Payments</option><option>Bug report</option></select></label>
        </div>
        <label className="block space-y-1 text-sm">Describe the issue<Textarea required minLength={3} maxLength={4000} rows={4} value={description} onChange={event => setDescription(event.target.value)} placeholder="Explain what happened and what you expected. Do not include patient-identifying information." /></label>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button type="submit" disabled={creating}>{creating ? "Sending…" : "Send request"}</Button></div>
      </form>}
      <div className="grid gap-4 md:grid-cols-[minmax(240px,0.8fr)_minmax(0,1.5fr)]">
        <section className="overflow-hidden rounded-2xl border"><div className="border-b px-4 py-3 font-medium">Your requests</div>
          {tickets.length === 0 ? <div className="p-5 text-sm text-muted-foreground">{loading ? "Loading requests…" : "No support requests yet."}</div> : <div className="divide-y">{tickets.map(ticket => <button key={ticket.id} type="button" onClick={() => setSelectedId(ticket.id)} className={`block w-full p-4 text-left transition hover:bg-muted/50 ${selectedId === ticket.id ? "bg-muted" : ""}`}><span className="block truncate text-sm font-medium">{ticket.subject}</span><span className="mt-1 block text-xs text-muted-foreground">{ticket.reference} · {statusLabel[ticket.status]}</span><span className="mt-1 block text-xs text-muted-foreground">{dateLabel(ticket.updatedAt)}</span></button>)}</div>}
        </section>
        <section className="flex min-h-72 flex-col overflow-hidden rounded-2xl border">
          {!selected ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-sm text-muted-foreground"><MessageCircle className="mb-3 h-8 w-8" />Select a request or create a new one.</div> : <>
            <div className="border-b p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-semibold">{selected.subject}</h2><p className="mt-1 text-xs text-muted-foreground">{selected.reference} · {selected.category}</p></div><span className="rounded-full border px-2.5 py-1 text-xs">{statusLabel[selected.status]}</span></div><p className="mt-3 whitespace-pre-wrap text-sm">{selected.description}</p></div>
            <div className="flex-1 space-y-3 p-4">{selected.messages.map(message => <article key={message.id} className="rounded-xl bg-muted/60 p-3"><div className="flex justify-between gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{message.author.username}</span><time>{dateLabel(message.createdAt)}</time></div><p className="mt-2 whitespace-pre-wrap text-sm">{message.body}</p></article>)}{selected.messages.length === 0 && <p className="text-sm text-muted-foreground">The team has not replied yet.</p>}</div>
            {selected.status !== "RESOLVED" && selected.status !== "CLOSED" && <form onSubmit={sendReply} className="flex items-end gap-2 border-t p-3"><Textarea aria-label="Reply to support" rows={2} maxLength={4000} required value={reply} onChange={event => setReply(event.target.value)} placeholder="Write a reply…" /><Button type="submit" size="icon" aria-label="Send reply" disabled={sending || !reply.trim()}><Send className="h-4 w-4" /></Button></form>}
          </>}
        </section>
      </div>
      <p className="text-xs text-muted-foreground">For privacy, do not include patient names, medical record numbers, passwords, or other sensitive personal information.</p>
    </main>
  )
}
