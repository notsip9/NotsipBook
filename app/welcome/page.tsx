import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  BookOpenText,
  BriefcaseBusiness,
  Camera,
  CheckCircle2,
  CircleDollarSign,
  Cloud,
  Download,
  FileText,
  LockKeyhole,
  MessageCircleMore,
  PackageOpen,
  Settings2,
  ShieldCheck,
  Smartphone,
  Users,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "NotsipBook | Product, Downloads, and Operations",
  description:
    "Download NotsipBook, open the social and messaging app, and learn how users, agents, employees, and administrators work.",
};

const androidDownloadUrl =
  "https://github.com/Notsip-995/NotsipBook-Releases/releases/latest/download/notsipbook-android.apk";
const latestReleaseUrl =
  "https://github.com/Notsip-995/NotsipBook-Releases/releases/latest";
const apiStatusUrl = "https://notsipbook-api-production-ccf3a85b.up.railway.app/health";

const productFeatures = [
  {
    icon: MessageCircleMore,
    title: "Messaging",
    description:
      "Private and group conversations with text, replies, reactions, voice messages, attachments, delivery state, and offline outbox support.",
  },
  {
    icon: Camera,
    title: "Posts and statuses",
    description:
      "Publish text, photos, and videos to the feed or share time-limited status updates with controlled media access.",
  },
  {
    icon: Video,
    title: "Reels and calls",
    description:
      "Share short-form video and start voice or video calls using realtime signaling and TURN connectivity.",
  },
  {
    icon: Users,
    title: "Communities",
    description:
      "Create communities and group spaces for institutions, classes, teams, announcements, and moderated discussion.",
  },
  {
    icon: BadgeCheck,
    title: "Trusted identity",
    description:
      "Support account verification, credential review, institutional identities, role-based access, and active-session enforcement.",
  },
  {
    icon: CircleDollarSign,
    title: "NotsipBooks wallet",
    description:
      "Run user transfers and supervised agent cash operations with transaction records, commissions, and audit history.",
  },
];

const operationsFeatures = [
  "Live operational overview and service health",
  "User, worker, agent, and role management",
  "Verification, moderation, reports, and support queues",
  "Wallet operations, commissions, and transaction review",
  "Feature switches and maintenance mode",
  "Architecture inventory and release build requests",
  "Immutable administrative audit history",
];

export default function WelcomePage() {
  return (
    <main className="min-h-screen bg-white text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      <header className="sticky top-0 z-50 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Link href="/welcome" className="flex min-w-0 items-center gap-3" aria-label="NotsipBook welcome">
            <Image src="/icon.svg" alt="" width={36} height={36} className="size-9 rounded-md" priority />
            <span className="truncate text-lg font-bold">NotsipBook</span>
          </Link>
          <nav className="ml-auto hidden items-center gap-5 text-sm font-medium md:flex">
            <a href="#product" className="hover:text-emerald-600">Product</a>
            <a href="#operations" className="hover:text-emerald-600">Operations</a>
            <a href="#downloads" className="hover:text-emerald-600">Downloads</a>
            <Link href="/manual" className="hover:text-emerald-600">Manual</Link>
          </nav>
          <Button asChild className="ml-auto bg-emerald-600 text-white hover:bg-emerald-700 md:ml-4">
            <Link href="/login">
              Sign in
              <ArrowRight />
            </Link>
          </Button>
        </div>
      </header>

      <section className="relative overflow-hidden bg-zinc-950 text-white">
        <div className="absolute inset-x-0 top-0 h-1 bg-yellow-400" />
        <div className="mx-auto flex min-h-[72svh] max-w-7xl flex-col justify-center px-4 py-16 sm:px-6 lg:py-24">
          <div className="max-w-4xl">
            <div className="mb-7 flex items-center gap-3 text-sm font-semibold text-yellow-300">
              <Image src="/icon.svg" alt="NotsipBook" width={48} height={48} className="size-12 rounded-md" priority />
              <span>Social, communication, and operations platform</span>
            </div>
            <h1 className="max-w-4xl text-5xl font-black leading-[1.03] sm:text-6xl lg:text-7xl">
              NotsipBook
            </h1>
            <p className="mt-6 max-w-3xl text-lg leading-8 text-zinc-300 sm:text-xl">
              A production platform for trusted communities to connect, publish, message, call,
              manage services, and coordinate day-to-day operations from web and native mobile apps.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg" className="bg-yellow-400 text-zinc-950 hover:bg-yellow-300">
                <a href={androidDownloadUrl}>
                  <Download />
                  Download Android
                </a>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-zinc-600 bg-transparent text-white hover:bg-white hover:text-zinc-950">
                <Link href="/login">
                  <Smartphone />
                  Open NotsipBook
                </Link>
              </Button>
              <Button asChild size="lg" variant="ghost" className="text-white hover:bg-zinc-800 hover:text-white">
                <Link href="/manual">
                  <BookOpenText />
                  Read the manual
                </Link>
              </Button>
            </div>
          </div>

          <div className="mt-14 grid max-w-5xl grid-cols-2 border-y border-zinc-700 sm:grid-cols-4">
            <HeroMetric label="Production web" value="Online" />
            <HeroMetric label="Android" value="Native release" />
            <HeroMetric label="Operations" value="Role controlled" />
            <HeroMetric label="Backend" value="Railway API" />
          </div>
        </div>
      </section>

      <section id="product" className="border-b border-zinc-200 bg-zinc-50 py-16 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="The product"
            title="One account for social connection and practical work"
            description="NotsipBook combines familiar communication tools with verified identity, institutional spaces, wallet services, and an operational control layer."
          />
          <div className="mt-10 grid gap-px overflow-hidden border border-zinc-200 bg-zinc-200 sm:grid-cols-2 lg:grid-cols-3 dark:border-zinc-700 dark:bg-zinc-700">
            {productFeatures.map((feature) => {
              const Icon = feature.icon;
              return (
                <article key={feature.title} className="bg-white p-6 dark:bg-zinc-950">
                  <div className="flex size-10 items-center justify-center rounded-md bg-emerald-600 text-white">
                    <Icon className="size-5" />
                  </div>
                  <h3 className="mt-5 text-lg font-bold">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                    {feature.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section id="operations" className="border-b border-zinc-200 py-16 dark:border-zinc-800">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <SectionHeading
              eyebrow="Operations platform"
              title="Control the service without editing code"
              description="The production admin console is part of the deployed NotsipBook site. Access is based on your normal account session and database role, with API-side permission enforcement."
            />
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild className="bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200">
                <Link href="/login?next=/admin">
                  <Settings2 />
                  Admin sign in
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/manual#admin">
                  Admin guide
                  <ArrowRight />
                </Link>
              </Button>
            </div>
          </div>

          <div className="border border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-center gap-3 border-b border-zinc-200 bg-white px-5 py-4 dark:border-zinc-700 dark:bg-zinc-950">
              <div className="flex size-9 items-center justify-center rounded-md bg-yellow-400 text-zinc-950">
                <Settings2 className="size-5" />
              </div>
              <div>
                <div className="font-bold">NotsipBook Operations</div>
                <div className="text-xs text-zinc-500">Founder and administrative control center</div>
              </div>
            </div>
            <div className="grid gap-px bg-zinc-200 sm:grid-cols-2 dark:bg-zinc-700">
              {operationsFeatures.map((feature) => (
                <div key={feature} className="flex gap-3 bg-white p-4 text-sm dark:bg-zinc-950">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  <span>{feature}</span>
                </div>
              ))}
              <div className="flex gap-3 bg-emerald-600 p-4 text-sm font-semibold text-white">
                <LockKeyhole className="mt-0.5 size-4 shrink-0" />
                <span>Protected by active sessions, roles, permissions, and audit logs</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="downloads" className="border-b border-zinc-200 bg-yellow-400 py-16 text-zinc-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Apps and access"
            title="Use NotsipBook on the device that fits the work"
            description="Android packages are published through verified GitHub Releases. The web app and operations consoles remain available through the production frontend."
          />
          <div className="mt-10 grid gap-4 lg:grid-cols-3">
            <DownloadPanel
              icon={PackageOpen}
              title="Android app"
              status="Signed production APK"
              description="Install the native Android package connected directly to the production Railway API."
              action={
                <Button asChild className="w-full bg-zinc-950 text-white hover:bg-zinc-800">
                  <a href={androidDownloadUrl}>
                    <Download />
                    Download APK
                  </a>
                </Button>
              }
            />
            <DownloadPanel
              icon={Smartphone}
              title="iPhone app"
              status="Project ready for Apple signing"
              description="The native iOS project is prepared. App Store or IPA distribution begins after Apple certificates and a provisioning profile are supplied."
              action={
                <Button asChild variant="outline" className="w-full border-zinc-950 bg-transparent">
                  <Link href="/manual#ios">
                    <FileText />
                    iPhone release checklist
                  </Link>
                </Button>
              }
            />
            <DownloadPanel
              icon={Cloud}
              title="Web application"
              status="Live production service"
              description="Use the browser application for the full NotsipBook experience and all role-based operations consoles."
              action={
                <Button asChild variant="outline" className="w-full border-zinc-950 bg-transparent">
                  <Link href="/login">
                    <ArrowRight />
                    Open web app
                  </Link>
                </Button>
              }
            />
          </div>
        </div>
      </section>

      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Choose your workspace"
            title="Every role sees the tools required for its responsibility"
            description="A single authentication system sends authorized accounts to the correct console. Permissions are enforced again by the backend for every protected operation."
          />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <RoleLink icon={Users} title="User" description="Feed, messaging, calls, communities, verification, and wallet." href="/login" />
            <RoleLink icon={CircleDollarSign} title="Agent" description="Cash operations, customers, transactions, commissions, and support." href="/login?next=/agent" />
            <RoleLink icon={BriefcaseBusiness} title="Employee" description="Operational queues, user support, moderation, and service oversight." href="/login?next=/employee" />
            <RoleLink icon={ShieldCheck} title="Administrator" description="Full operations, staff, feature, maintenance, and release control." href="/login?next=/admin" />
          </div>
        </div>
      </section>

      <footer className="border-t border-zinc-800 bg-zinc-950 py-10 text-zinc-300">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:flex-row lg:items-center">
          <div className="flex items-center gap-3">
            <Image src="/icon.svg" alt="" width={36} height={36} className="size-9 rounded-md" />
            <div>
              <div className="font-bold text-white">NotsipBook</div>
              <div className="text-xs text-zinc-500">Production platform</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-3 text-sm lg:ml-auto">
            <Link href="/manual" className="hover:text-white">Manual</Link>
            <a href={apiStatusUrl} className="hover:text-white">API health</a>
            <a href={latestReleaseUrl} className="inline-flex items-center gap-1.5 hover:text-white">
              <PackageOpen className="size-4" />
              Latest release
            </a>
            <Link href="/login?next=/admin" className="hover:text-white">Admin</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}

function HeroMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-zinc-700 px-4 py-4 first:border-l-0 sm:border-l">
      <div className="text-xs uppercase text-zinc-500">{label}</div>
      <div className="mt-1 font-bold text-white">{value}</div>
    </div>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="max-w-3xl">
      <div className="text-xs font-black uppercase text-emerald-700 dark:text-emerald-400">{eyebrow}</div>
      <h2 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">{title}</h2>
      <p className="mt-4 text-base leading-7 text-zinc-600 dark:text-zinc-400">{description}</p>
    </div>
  );
}

function DownloadPanel({
  icon: Icon,
  title,
  status,
  description,
  action,
}: {
  icon: typeof PackageOpen;
  title: string;
  status: string;
  description: string;
  action: React.ReactNode;
}) {
  return (
    <article className="flex min-h-72 flex-col border border-zinc-950 bg-yellow-300 p-6">
      <Icon className="size-8" />
      <h3 className="mt-5 text-xl font-black">{title}</h3>
      <div className="mt-1 text-xs font-bold uppercase">{status}</div>
      <p className="mt-4 flex-1 text-sm leading-6">{description}</p>
      <div className="mt-6">{action}</div>
    </article>
  );
}

function RoleLink({
  icon: Icon,
  title,
  description,
  href,
}: {
  icon: typeof Users;
  title: string;
  description: string;
  href: string;
}) {
  return (
    <Link href={href} className="group border border-zinc-200 p-5 transition-colors hover:border-emerald-600 dark:border-zinc-700">
      <div className="flex items-center justify-between">
        <Icon className="size-6 text-emerald-600" />
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
      </div>
      <h3 className="mt-5 font-bold">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">{description}</p>
    </Link>
  );
}
