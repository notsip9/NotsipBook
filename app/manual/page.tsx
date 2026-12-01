import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  BriefcaseBusiness,
  CheckCircle2,
  CircleDollarSign,
  Cloud,
  Download,
  KeyRound,
  PackageOpen,
  Settings2,
  ShieldCheck,
  Smartphone,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "NotsipBook Manual",
  description: "User, agent, employee, administrator, Android, and iOS guidance for NotsipBook.",
};

const androidDownloadUrl =
  "https://github.com/Notsip-995/NotsipBook-Releases/releases/latest/download/notsipbook-android.apk";

const userSteps = [
  "Sign in with your NotsipBook username or account email and password.",
  "Use the main navigation to open the feed, chats, reels, communities, wallet, profile, and settings.",
  "Create posts, reels, and statuses from the publishing controls and choose media from your device.",
  "Open a chat to send text, voice messages, images, videos, audio, or documents and to start a call.",
  "When connectivity drops, supported activity is retained locally and synchronized after the connection returns.",
  "Use verification and privacy settings to manage trusted identity and account visibility.",
];

const agentSteps = [
  "Sign in at the normal production login page; an authorized agent is routed to `/agent`.",
  "Use the dashboard to see assigned operational totals and current agent status.",
  "Look up an active customer before starting cash-in or cash-out activity.",
  "Review the amount, customer, reference, and operation type before confirmation.",
  "Use transactions and commissions to reconcile completed work.",
  "Open support when an operation needs investigation; do not retry uncertain wallet operations blindly.",
];

const employeeSteps = [
  "Sign in through `/login?next=/employee` with an active employee or moderator account.",
  "The navigation only shows modules allowed by the account role and additional permissions.",
  "Use user, verification, moderation, report, and support queues according to the assigned department.",
  "Use health and analytics to inspect service activity, failed jobs, and operational workload.",
  "Every sensitive change is performed by a protected API route and recorded in audit history.",
];

const adminSteps = [
  "Sign in through `/login?next=/admin` with an active ADMIN or SUPER_ADMIN account.",
  "Use Overview for the production summary, service health, workload, and financial activity.",
  "Use Users and Workers to change account status, assign staff roles, departments, titles, and permissions.",
  "Use Agents to create or maintain agent profiles, tiers, status, limits, and operational access.",
  "Use Control center > Features to turn a core capability on or off, add a managed feature, or edit its description.",
  "Use Control center > Availability to put normal users into maintenance mode while administrators retain access.",
  "Use Control center > Builds to request web, Android, iOS, or combined release workflows from GitHub Actions.",
  "Use Audit history after high-impact actions to confirm who changed what and when.",
];

export default function ManualPage() {
  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/welcome" className="flex items-center gap-3">
            <Image src="/icon.svg" alt="" width={36} height={36} className="size-9 rounded-md" />
            <span className="font-bold">NotsipBook Manual</span>
          </Link>
          <Button asChild variant="ghost" className="ml-auto">
            <Link href="/welcome">
              <ArrowLeft />
              Product site
            </Link>
          </Button>
        </div>
      </header>

      <section className="border-b border-zinc-800 bg-zinc-950 py-16 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-xs font-black uppercase text-yellow-300">Guiding manual</div>
          <h1 className="mt-3 max-w-4xl text-4xl font-black sm:text-5xl">
            Using NotsipBook by role and responsibility
          </h1>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-zinc-300">
            This guide explains the normal production workflows for users, agents, employees, and administrators,
            plus Android installation and the remaining Apple signing process.
          </p>
          <nav className="mt-8 flex flex-wrap gap-2 text-sm">
            <ManualAnchor href="#user" label="User" />
            <ManualAnchor href="#agent" label="Agent" />
            <ManualAnchor href="#employee" label="Employee" />
            <ManualAnchor href="#admin" label="Administrator" />
            <ManualAnchor href="#android" label="Android" />
            <ManualAnchor href="#ios" label="iPhone" />
          </nav>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <GuideSection
          id="user"
          icon={UserRound}
          eyebrow="User application"
          title="Connect, publish, message, and manage your account"
          intro="The normal user application is the authenticated experience at the production frontend."
          steps={userSteps}
          actionHref="/login"
          actionLabel="User sign in"
        />
        <GuideSection
          id="agent"
          icon={CircleDollarSign}
          eyebrow="Agent workspace"
          title="Serve customers and reconcile wallet operations"
          intro="The agent console is for authorized field or service agents. Agent status and permissions must remain active."
          steps={agentSteps}
          actionHref="/login?next=/agent"
          actionLabel="Agent sign in"
        />
        <GuideSection
          id="employee"
          icon={BriefcaseBusiness}
          eyebrow="Employee workspace"
          title="Handle operational queues with assigned permissions"
          intro="Employees and moderators receive only the operational tools allowed by their role and staff profile."
          steps={employeeSteps}
          actionHref="/login?next=/employee"
          actionLabel="Employee sign in"
        />
        <GuideSection
          id="admin"
          icon={ShieldCheck}
          eyebrow="Founder and administrator"
          title="Control production through the deployed operations platform"
          intro="The admin portal does not use localhost or a separate password system. It uses the production login, secure session cookies, active database roles, staff status, permission checks, and audit logs."
          steps={adminSteps}
          actionHref="/login?next=/admin"
          actionLabel="Admin sign in"
        />

        <section id="android" className="scroll-mt-24 border-t border-zinc-200 py-12 dark:border-zinc-800">
          <div className="grid gap-8 lg:grid-cols-[0.75fr_1.25fr]">
            <div>
              <PackageOpen className="size-9 text-emerald-600" />
              <div className="mt-5 text-xs font-black uppercase text-emerald-700 dark:text-emerald-400">Android</div>
              <h2 className="mt-2 text-3xl font-black">Install the signed APK</h2>
              <p className="mt-4 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                The Android package is a Capacitor native application connected directly to the production Railway API.
              </p>
            </div>
            <div className="border border-zinc-200 bg-white p-6 dark:border-zinc-700 dark:bg-zinc-900">
              <ol className="space-y-4">
                <InstallStep number="1" text="Download the latest signed APK from the release link below." />
                <InstallStep number="2" text="Allow installation from the browser or file manager when Android asks." />
                <InstallStep number="3" text="Open the downloaded APK and confirm installation." />
                <InstallStep number="4" text="Launch NotsipBook and sign in with the same production account used on the web." />
              </ol>
              <Button asChild className="mt-6 bg-emerald-600 text-white hover:bg-emerald-700">
                <a href={androidDownloadUrl}>
                  <Download />
                  Download Android APK
                </a>
              </Button>
            </div>
          </div>
        </section>

        <section id="ios" className="scroll-mt-24 border-t border-zinc-200 py-12 dark:border-zinc-800">
          <div className="grid gap-8 lg:grid-cols-[0.75fr_1.25fr]">
            <div>
              <Smartphone className="size-9 text-emerald-600" />
              <div className="mt-5 text-xs font-black uppercase text-emerald-700 dark:text-emerald-400">iPhone and iPad</div>
              <h2 className="mt-2 text-3xl font-black">Complete Apple signing on macOS</h2>
              <p className="mt-4 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                The Xcode project is prepared, but Apple requires an enrolled development team, distribution certificate,
                provisioning profile, and export configuration before a signed IPA can exist.
              </p>
            </div>
            <div className="border border-zinc-200 bg-white p-6 dark:border-zinc-700 dark:bg-zinc-900">
              <ol className="space-y-4">
                <InstallStep number="1" text="Open `ios/App/App.xcworkspace` on a Mac with the current Xcode release." />
                <InstallStep number="2" text="Choose the NotsipBook Apple developer team and confirm bundle ID `com.notsipbook.app`." />
                <InstallStep number="3" text="Create or install an App Store distribution certificate and matching provisioning profile." />
                <InstallStep number="4" text="Archive the Release scheme for a generic iOS device, then distribute through App Store Connect or export an IPA." />
                <InstallStep number="5" text="Add the signing values to GitHub repository secrets so later admin build requests can publish iOS automatically." />
              </ol>
            </div>
          </div>
        </section>

        <section className="border-t border-zinc-200 py-12 dark:border-zinc-800">
          <div className="grid gap-4 sm:grid-cols-3">
            <ReferenceLink icon={Cloud} href="https://notsipbook.vercel.app" label="Production frontend" />
            <ReferenceLink icon={KeyRound} href="/login?next=/admin" label="Production admin login" />
            <ReferenceLink icon={Settings2} href="https://notsipbook-api-production-ccf3a85b.up.railway.app/health" label="API health" />
          </div>
        </section>
      </div>
    </main>
  );
}

function ManualAnchor({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className="border border-zinc-700 px-3 py-2 font-medium hover:border-yellow-300 hover:text-yellow-300">
      {label}
    </a>
  );
}

function GuideSection({
  id,
  icon: Icon,
  eyebrow,
  title,
  intro,
  steps,
  actionHref,
  actionLabel,
}: {
  id: string;
  icon: typeof UserRound;
  eyebrow: string;
  title: string;
  intro: string;
  steps: string[];
  actionHref: string;
  actionLabel: string;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-zinc-200 py-12 first:border-t-0 dark:border-zinc-800">
      <div className="grid gap-8 lg:grid-cols-[0.75fr_1.25fr]">
        <div>
          <Icon className="size-9 text-emerald-600" />
          <div className="mt-5 text-xs font-black uppercase text-emerald-700 dark:text-emerald-400">{eyebrow}</div>
          <h2 className="mt-2 text-3xl font-black">{title}</h2>
          <p className="mt-4 text-sm leading-6 text-zinc-600 dark:text-zinc-400">{intro}</p>
          <Button asChild variant="outline" className="mt-6">
            <Link href={actionHref}>
              <KeyRound />
              {actionLabel}
            </Link>
          </Button>
        </div>
        <div className="border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
          {steps.map((step, index) => (
            <div key={step} className="flex gap-4 border-b border-zinc-200 p-5 last:border-b-0 dark:border-zinc-700">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-zinc-950 text-xs font-bold text-white dark:bg-white dark:text-zinc-950">
                {index + 1}
              </div>
              <p className="text-sm leading-6">{step}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function InstallStep({ number, text }: { number: string; text: string }) {
  return (
    <li className="flex gap-4 text-sm leading-6">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-yellow-400 font-bold text-zinc-950">
        {number}
      </span>
      <span>{text}</span>
    </li>
  );
}

function ReferenceLink({
  icon: Icon,
  href,
  label,
}: {
  icon: typeof Cloud;
  href: string;
  label: string;
}) {
  const external = href.startsWith("http");
  const content = (
    <>
      <Icon className="size-5 text-emerald-600" />
      <span className="font-semibold">{label}</span>
      <CheckCircle2 className="ml-auto size-4 text-zinc-400" />
    </>
  );

  return external ? (
    <a href={href} className="flex items-center gap-3 border border-zinc-200 bg-white p-4 hover:border-emerald-600 dark:border-zinc-700 dark:bg-zinc-900">
      {content}
    </a>
  ) : (
    <Link href={href} className="flex items-center gap-3 border border-zinc-200 bg-white p-4 hover:border-emerald-600 dark:border-zinc-700 dark:bg-zinc-900">
      {content}
    </Link>
  );
}
