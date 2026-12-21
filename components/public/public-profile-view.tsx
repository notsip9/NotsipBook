import Link from "next/link";
import { BadgeCheck, Building2, Clock3, MapPin, ShieldCheck, Users } from "lucide-react";
import type { PublicProfile } from "@/lib/public-profile";

function formatDate(value: string | null) {
  if (!value) {
    return null;
  }
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const LEVEL_LABEL: Record<PublicProfile["identityLevel"], string> = {
  UNVERIFIED: "Not yet verified",
  IDENTITY_VERIFIED: "Identity verified",
  CREDENTIAL_VERIFIED: "Credential verified",
  EMPLOYMENT_CONFIRMED: "Employment confirmed",
};

const POSITION_LABEL: Record<string, string> = {
  ACTIVE: "Currently active",
  ON_LEAVE: "On leave",
  ENDED: "Ended",
  PENDING: "Awaiting confirmation",
};

export function PublicProfileView({ profile }: { profile: PublicProfile }) {
  const currentBadges = profile.verifiedAs.filter((badge) => badge.status === "CURRENT");
  const expiredBadges = profile.verifiedAs.filter((badge) => badge.status === "EXPIRED");
  const activePositions = profile.worksAt.filter((position) => position.status === "ACTIVE");

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-16 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-lg font-black tracking-tight text-white">
          NotsipBook
        </Link>
        <Link
          href="/"
          className="rounded-full border border-white/25 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
        >
          Open app
        </Link>
      </header>

      <section className="overflow-hidden rounded-[1.5rem] border border-white/12 bg-white/[0.06]">
        {profile.coverPhotoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={profile.coverPhotoUrl} alt="" className="h-28 w-full object-cover" />
        ) : (
          <div className="h-20 w-full bg-gradient-to-r from-emerald-500/25 via-emerald-400/10 to-transparent" />
        )}

        <div className="flex flex-col gap-3 p-5">
          <div className="flex items-start gap-3">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-white/20 bg-white/10">
              {profile.profilePictureUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profile.profilePictureUrl} alt={profile.username} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xl font-black text-white/70">
                  {profile.username.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-black text-white">{profile.username}</h1>
              <p className="truncate text-xs text-white/55">{profile.handle}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  {LEVEL_LABEL[profile.identityLevel]}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] text-white/70">
                  <Users className="h-3 w-3" aria-hidden="true" />
                  Trust {profile.trust.score} · {profile.trust.tier.toLowerCase()}
                </span>
              </div>
            </div>
          </div>

          {profile.headline ? (
            <p className="rounded-2xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm font-medium leading-relaxed text-white">
              {profile.headline}
            </p>
          ) : null}

          {profile.bio ? <p className="text-sm leading-relaxed text-white/70">{profile.bio}</p> : null}
        </div>
      </section>

      {currentBadges.length > 0 ? (
        <section className="rounded-[1.5rem] border border-white/12 bg-white/[0.06] p-5">
          <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-white/45">Verified as</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {currentBadges.map((badge) => (
              <li key={`${badge.category}-${badge.title}`} className="flex gap-3">
                <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white">{badge.title}</div>
                  <div className="text-xs text-white/55">
                    {badge.issuer ?? "Issuer not recorded"} · {badge.jurisdiction}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/40">
                    {formatDate(badge.reviewedAt) ? <span>Reviewed {formatDate(badge.reviewedAt)}</span> : null}
                    {formatDate(badge.expiresAt) ? <span>Valid until {formatDate(badge.expiresAt)}</span> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {activePositions.length > 0 ? (
        <section className="rounded-[1.5rem] border border-white/12 bg-white/[0.06] p-5">
          <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-white/45">Works at</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {activePositions.map((position) => (
              <li key={`${position.institution}-${position.role}`} className="flex gap-3">
                <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white">
                    {position.role} · {position.institution}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/55">
                    {position.location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        {position.location}
                      </span>
                    ) : null}
                    <span>{POSITION_LABEL[position.status] ?? position.status}</span>
                    {position.confirmedAt ? <span>Confirmed {formatDate(position.confirmedAt)}</span> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {expiredBadges.length > 0 ? (
        <section className="rounded-[1.5rem] border border-amber-400/25 bg-amber-400/[0.06] p-5">
          <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-amber-300/80">
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
            Expired
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {expiredBadges.map((badge) => (
              <li key={`expired-${badge.category}-${badge.title}`} className="text-xs text-amber-100/70">
                {badge.title} — expired {formatDate(badge.expiresAt) ?? "date not recorded"}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="px-1 text-[11px] leading-relaxed text-white/35">{profile.disclosure}</p>

      <div className="rounded-[1.5rem] border border-white/12 bg-white/[0.06] p-4 text-center">
        <div className="text-sm font-semibold text-white">Work with {profile.username} on NotsipBook</div>
        <p className="mt-1 text-xs leading-relaxed text-white/60">
          Send notsipbooks, agree a price, and keep the whole conversation in one place. Every account is bound to a
          device key, so you always know who you are dealing with.
        </p>
        <Link
          href="/"
          className="mt-3 block rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-white/90"
        >
          Open NotsipBook
        </Link>
      </div>
    </div>
  );
}
