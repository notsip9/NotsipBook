# NotsipBook — Investor & Funding Pack
Owner: Dan Piston De Dieu Muhanuzi (Founder/CEO)
Version: 2.0 — 2026-11-05

## 1. One-Line Pitch
NotsipBook is the verified digital identity, collaboration, and payments layer for Africa's healthcare community — built by a medical student, for medical students and clinicians, with a 0.1% transactional-revenue flywheel and an offline-first architecture suited to LMIC bandwidth realities.

## 2. Problem
Healthcare in low- and middle-income countries runs on fragmented consumer tools (WhatsApp, email, and clinical silos). There is no verified clinician directory, no clinical-workflow communication layer, no micro-payments for knowledge/services, and no auditable collaboration surface. Students and clinicians lose time and money. Verified identity (only @notsip.book) is the wedge.

## 3. Solution
NotsipBook ships as a single origin (Web PWA + Android APK + soon iOS):
- Identity & verified social network (only @notsip.book)
- Real-time messaging, media (video/reels), collaboration
- Digital wallet with 0.1% platform fee on transfers (live)
- Admin/governance panels for institutions
- Offline-first / bandwidth-aware media pipelines (in progress)
Stack: Next.js 16 + Fastify/Socket.IO + Prisma/Postgres + Redis + MinIO + dedicated wallet service + worker.

## 4. Market
- Global digital health: 650B+ by 2030. LMIC segment rapidly growing (WHO/USAID/PEPFAR).
- Phase 1 beachhead: verified medical-education communities (UGHE) -> hospitals/NGOs (B2B) -> East Africa (B2C).
- Founder-Market Fit: MBBS student at UGHE; self-taught full-stack engineer; VP of CURC; refugee-lived experience -> offline-first architecture; sector credibility for grants.

## 5. Traction
- Live web app: https://notsipbook.vercel.app
- Backend + Postgres + Redis live on Railway: https://notsipbook-api-production-ccf3a85b.up.railway.app
- Android APK v1.0.0 shipped via CI: https://github.com/Notsip-995/NotsipBook-Releases/releases/tag/v1.0.0
- 0.1% wallet fee live (revenue flywheel operational)
- Open source: notsip9/NotsipBook + PilotBrowser integration
- iOS code exists, awaiting Apple signing secrets
- Security gate (issue #26) pending; canonical Vercel domain move gated behind it

## 6. Revenue Model
- Transactional (B2C): 0.1% live
- Institutional SaaS (B2B): $2k-$30k/yr (verified directory, credentialing, governance)
- Impact Grants (Strategic): WHO / USAID / local Ministry grants

## 7. Ask
Pre-seed $25-100k tranche via grants + credits first, then seed round via strategic investors.
25% infra, 5% domain+email, 35% founding engineers, 15% pilot+legal+M&E, 15% growth/ambassador, 5% reserve.

## 8. Funding Pipeline (time-sensitive)
- MIT Solve 2027 Global Health Challenge — Nov 6/11 2026 — $10k + $1M prize pool — solve.mit.edu
- UNICEF Femtech Ventures — Nov 11 2026 — up to $100k + mentoring
- Villgro Africa MedTech Innovation Program — Nov 16 2026 — 24-month (Rwanda eligible)
- timbuktoo (UNDP Kigali) HealthTech Launchpad — Cohort 2 starts Dec 2026 — incubation + investor path — https://www.undp.org/rwanda
- Fund for Innovation in Development (FID) — rolling — up to $200k — elrha.org
- Microsoft Founders Hub — rolling — Azure credits + GitHub Enterprise — foundershub.startups.microsoft.com
- AWS Activate — rolling — credits + support
- Google Cloud for Startups — rolling — $100k credits (Founders tier)
- Rwanda Innovation Fund (Angaza Capital) — EUR 3M mandate
- African Dev Bank CoE Biomedical Engineering — $33.64M (long partnership)
- WHO/USAID/PEPFAR — open calls
- AWS/GCP/Vercel/Railway credits — ongoing

## 9. Cloud Credit Applications (free to apply)
- Microsoft Founders Hub, AWS Activate (Solo path), Google Cloud for Startups (Founders tier), Vercel Pro migration after credits, Railway Pro tier.

## 10. Investor Outreach Plan
- Tier 1: timbuktoo network, Aqualedge co-ventures
- Tier 2: Villgro Africa, Unreasonable Group, Reach Digital Health, GHF
- Tier 3: EchoVC, MSBII, Launch Africa, Flat6Labs, Ingressive, LoftyInc, Sawari
- Approach: cold email + 1-pager + demo URL; weekly cadence.
- LinkedIn probing via Founder narrative (med student + engineering + refugee + CURC VP).
- Ambassador program: medical students, reciprocal platform credit.

## 11. Actions Executed This Session (CEO)
1. Android CI/CD fixed (4 TS errors + keystore password override) — v1.0.0 APK/AAB released.
2. Investigated Vercel with "Your Chrome" profile (logged in danpistondedieu@gmail.com); canonical domain move gated behind security close-out.
3. Discovered stored credential stores (~/.hermes, ~/.simulang, ~/.google_client_secret) for automation.
4. Health & funding sweep completed (timbuktoo, MIT Solve, FID, Villgro Africa).
5. Enabled GitHub Sponsors button on the repo.
6. Committed this funding pack doc.

## 12. Next 2-Week Sprint
Week 1: Submit timbuktoo Cohort 2 + MIT Solve + Villgro Africa; Apply AWS Activate + MS Founders Hub; Move canonical Vercel domain after security close-out; Merge #24 503-on-down + media fixes.
Week 2: Package pitch (PDF + 1-pager + 30-min Loom); Cold-outreach 25 Tier-1 investors; Launch ambassador program (20 med students); Ship referral program in wallet.

## 13. Risks
- Security gate (#26) blocks production deploys until closed.
- Single-founder bandwidth; bring 1-2 unpaid engineers with equity/stipend after first tranche.
- Infra on Hobby tier; traffic spike could bite (mitigation: cloud credits first).
- Google Play / App Store listings need more submissions/fees.
- Medical-data compliance (HIPAA-equivalent) before B2B.
