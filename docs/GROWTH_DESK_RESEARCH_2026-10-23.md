# NotsipBook Growth Desk — 23 October 2026

**Status:** Research and draft preparation only. No external contacts, applications, publication, hiring, offers, payments, ad spend, or production changes occurred.

## Executive decisions

1. **Prioritize timbuktoo HealthTech LaunchPad** for the December 2026 cohort; applications are rolling and the exact cohort date is not announced.
2. **Do not prioritize Villgro MORE HEALTH for Africa Cohort 3** unless the founder can substantiate the published scale thresholds.
3. **Screen credits before applying.** Keep the current Vercel/Railway stack; no migration or upgrade is recommended while production is not release-ready.
4. **Start institutional outreach only after founder approval**, proposing short discovery sessions with synthetic data only.
5. **HOLD public promotion.** The new Vercel project is not marked live, its latest deployment is canceled, the latest READY deployment is preview-only, the canonical domain remains on the old project, and the last verified anonymous session response exposed TURN authentication fields.

## 1. Current funding and accelerator opportunities

### A. UNDP timbuktoo HealthTech LaunchPad — priority 1

- **Official status/deadline:** rolling applications. The Cohort 1 window is closed; applications received now are being considered for Cohort 2, planned for **December 2026**. Exact dates are “to be announced.” Cohorts 3 and 4 are planned for March and June 2027.
- **Eligibility:** African health-tech startup with a prototype/MVP, committed founding team, clearly defined healthcare/value-chain challenge, and growth/scalability potential.
- **Funding type:** incubation, mentoring, access to experts/entrepreneurs, pan-African network and investment-readiness support. The current LaunchPad call does **not** promise a cash grant or investment.
- **Fee:** no application fee is stated on the public call. Confirm any travel or participation costs before accepting a place.
- **Fit:** strongest near-term route if the founder can provide truthful team, business-model and validation facts. Describe NotsipBook as working but not yet publicly launched; distinguish implemented functionality from adoption, revenue and clinical outcomes.
- **Official call:** https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups
- **Application:** https://airtable.com/appYbpSCCV1VosC1M/pagMQfKHj9mIYPFyN/form
- **Eligibility questions:** the official call lists loretta.awiapo@undp.org for technical or eligibility questions.

### B. Villgro Africa / Boehringer Ingelheim — MORE HEALTH for Africa Cohort 3

- **Official status/deadline:** Villgro’s funding-call index lists Cohort 3 under “Open Calls,” but the Cohort 3 page does not show a closing date. Check the application portal directly before allocating time.
- **Funding type:** catalytic grants up to **€80,000**, plus incubation/acceleration, research support, investor connections and networking for selected ventures.
- **Published requirements:** post-revenue African social enterprise; approximately **US$300,000 annual revenue**, demonstrated impact/reach of **100,000 people**, a dedicated team, and a clear plan to raise **US$1 million+** in the following year.
- **Fee:** no application fee is stated on the reviewed pages; confirm before submitting.
- **Fit:** low unless all scale requirements can be evidenced.
- **Open-call index:** https://villgroafrica.org/news-events/funding-calls/
- **Cohort page:** https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- **Application portal:** https://app.babele.co/application-definition/1012

### C. coElevate / SFH Access Fund 2 Cycle 2 — open but not a fit

- **Deadline:** **31 October 2026, West Africa Time**; rolling review.
- **Funding type:** US$5,000–US$10,000 milestone-linked catalytic capital, disbursed in tranches; published equity range **10–20%**.
- **Eligibility/focus:** registered West African ventures in WASH and pharmaceutical R&D; PharmaTech and non-communicable disease applications may also be considered.
- **Decision:** do not apply on current facts. Rwanda is outside the stated geographic scope, and NotsipBook’s general professional-community platform is not within the stated primary focus.
- **Official page:** https://coelevate.sfhaccess.com/

### D. Other programmes

No other open, no-fee direct cash grant with a clearly verified fit for a working but not-yet-publicly-launched medical-community platform based in Rwanda was confirmed in this review. Do not treat closed cohorts or general accelerator landing pages as active funding calls.

## 2. Cloud credits and low-cost hosting

| Provider | Published route | Eligibility / cost caveat | Recommendation |
|---|---|---|---|
| Cloudflare for Startups | Tier 3 advertises **US$10,000** in credits; larger tiers up to US$350,000 | Public criteria include incorporation within 10 years, a live public website, public presence on LinkedIn/X/GitHub, first-time programme application, for-profit status and a matching business-domain email. The page also lists “funded within the last 12 months,” while Tier 3 says bootstrapped/self-funded and under US$1M raised; clarify this apparent conflict. Credits last one year; overages may be charged to the registered card. | Cloudflare is already in use. Ask about eligibility only; do not reconnect or migrate. https://www.cloudflare.com/startups/ |
| AWS Activate Founders | Starts with **US$1,000**, selected eligible applicants may receive up to **US$5,000**; Portfolio tier advertises up to US$200,000 | Pre-Series B, founded within 10 years, paid-tier AWS account, and new to credits or requesting more than previously received. Portfolio requires an Activate Provider Org ID. | Apply only if AWS genuinely fits the architecture; do not migrate just for credits. https://aws.amazon.com/it/startups/credits/ |
| Google Cloud Start | **US$2,000 for 12 months** | Working MVP, clear business model, plans to seek venture funding soon, founded within the last 24 months, and no Google Cloud credits beyond free trial. Acceptance is discretionary. | Check company age and prior-credit history first. https://cloud.google.com/startup/pre-funded |
| Microsoft for Startups | Up to **US$150,000** in Azure credits over time for eligible startups; eligible Investor Network-backed startups may unlock up to US$200,000 | Credits depend on verified progress, service adoption and sustained usage; not a guaranteed flat grant. | Screen business and investor-network eligibility. https://learn.microsoft.com/en-us/startups/benefits |
| Vercel for Startups | Up to **US$30,000** flexible commitment for one year | Requires approved startup-partner affiliation and proof, Series A or earlier, application within 12 months of the latest funding round, company website/email, and a payment method. Credits can be exhausted; standard billing then applies. | Check partner/funding fit and overage controls first. https://vercel.com/startups/credits |
| Railway | Trial: US$5 credits for 30 days then US$1/month allowance; Hobby **US$5/month minimum** including US$5 usage; Pro **US$20/month minimum** including US$20 usage | Additional usage is billed; current NotsipBook account plan and bill were not verified in this run. | Keep existing services and measure actual spend. https://railway.com/pricing |
| Cloudflare R2 | Standard tier includes **10 GB-month**, **1 million Class A** and **10 million Class B** operations per month; internet egress is free | Requests/storage beyond the free tier cost money; object permissions, lifecycle, backups and recovery need design. | Potential future media-storage option only; do not migrate before a safe storage audit. https://developers.cloudflare.com/r2/pricing/ |

**Important Vercel plan note:** Vercel Hobby is restricted to personal/non-commercial use. NotsipBook should verify the current team plan and terms before a commercial public launch. No upgrade was made. https://vercel.com/docs/limits/fair-use-guidelines#commercial-usage

## 3. Rwanda pilot and strategic-partner discovery

These are **potential discovery routes only**. No partner, endorsement, funded pilot, integration or institutional approval is confirmed.

1. **National Health Intelligence Center (NHIC):** the official portal invites health-innovation submissions. A submission is not a grant or pilot guarantee. https://nhic.moh.gov.rw/
2. **Rwanda Medical Association (RMA):** clinician-workflow and professional-network discovery. https://rma.rw/contact
3. **Rwanda Health Informatics Alliance (RHIA):** digital-health, data-governance and interoperability feedback. https://rhia.rw/about-us/
4. **University of Global Health Equity (UGHE) Innovation Center:** academic feedback on learning/workforce workflows and responsible innovation. https://ughe.org/innovation-center/
5. **King Faisal Hospital Rwanda:** ask through the general contact route which team handles digital/workforce innovation discovery; no open NotsipBook pilot call was verified. https://kfh.rw/contact/
6. **Partners In Health / Inshuti Mu Buzima:** possible health-workforce/learning discovery; no open NotsipBook pilot programme was verified. https://www.pih.org/country/rwanda

**Safe pilot proposal:** a short, time-limited workflow-discovery/usability session using synthetic data only. Do not ingest patient records, request clinical-system access, recruit staff, or imply a clinical study without the appropriate institutional permissions. Agree scope, participant group, data collected, success criteria and exit path in writing before any pilot.

## 4. Investor watchlist — not contacted

### Seedstars Africa Ventures
- Official page states initial investments of **US$250,000–US$2 million**.
- It seeks talented teams, products/services in strong demand, scalable innovation and **post-revenue companies with demonstrated growth**.
- No public deadline found.
- **Fit:** watchlist until NotsipBook can present substantiated demand, revenue/growth evidence and team details.
- Official page: https://www.seedstars.com/funds/africa-ventures/

### Launch Africa Ventures
- Invests from pre-seed through Series A in African-core businesses, with interest in HealthTech and B2B/B2B2C.
- Published FAQ says it prefers **US$25,000 net MRR and 10%+ month-over-month growth**, usually wants commercial pilots/POCs, and rarely invests pre-revenue unless technology/IP is exceptional.
- Equity/SAFE instruments; no dated deadline found.
- **Fit:** defer until actual validation and commercial evidence exist.
- Official FAQ/application route: https://www.launchafrica.vc/faqs/

### Baobab Network
- Official application platform exists, but current standard investment terms and a closing date were not verified.
- **Fit:** optional early-stage screening after the founder fact pack is ready. Do not infer investment terms.
- Official platform: https://platform.thebaobabnetwork.com/

## 5. Nonbinding outreach drafts — NOT SENT

### A. timbuktoo eligibility/application clarification
**Subject:** NotsipBook — December 2026 HealthTech LaunchPad eligibility

Hello timbuktoo HealthTech LaunchPad team,

I am preparing an application for NotsipBook, a working but not-yet-publicly-launched verification-gated professional community platform for clinicians, healthcare organisations, NGOs and medical students. Could you clarify the Cohort 2 timeline, the expected evidence for a committed founding team and market validation, and whether the programme has application, participation or travel costs?

We will distinguish implemented functionality from adoption, revenue, clinical outcomes, regulatory status and partnerships that have not been independently verified.

Thank you for directing me to the relevant requirements.

Kind regards,  
NotsipBook founder

### B. RHIA / RMA workflow discovery
**Subject:** Request for a nonbinding health-workflow discovery conversation

Hello team,

I am exploring whether NotsipBook may be relevant to professional communication, peer collaboration or learning workflows within the medical community. The platform is working but has not yet launched publicly. We are not claiming institutional integration, clinical validation or an existing partnership.

Would you advise on the appropriate route for a short discovery conversation or feedback session? Any demonstration would use synthetic data only and would not require patient records or access to clinical systems.

This is exploratory and does not presume endorsement or commitment.

Thank you,  
NotsipBook founder

### C. NHIC innovation-intake clarification
**Subject:** Clarification on NHIC’s health-innovation submission process

Hello NHIC team,

I am checking whether NotsipBook, a working but not-yet-publicly-launched verification-gated professional network for the medical community, is suitable for the health-innovation submission route. Our initial discussion would focus on professional collaboration and learning workflows, without patient-record ingestion or clinical-system integration.

Could you point me to the review process and required materials? This inquiry does not presume a partnership, endorsement or funding opportunity.

Thank you,  
NotsipBook founder

### D. Hospital / UGHE discovery
**Subject:** Request for a short, nonbinding professional-workflow discovery session

Hello team,

I am exploring how NotsipBook might support professional collaboration and learning workflows across the medical community. The platform is working but has not yet launched publicly. Would your team advise whether a short discovery conversation or usability-feedback session is appropriate, and which institutional process should be followed?

Any demonstration would use fictional/synthetic data only and would not require patient records, staff credentials or access to clinical systems. This is exploratory and does not presume a partnership, endorsement or commitment.

Kind regards,  
NotsipBook founder

### E. Investor stage-fit inquiry
**Subject:** Stage-fit question — NotsipBook, Rwanda/Africa

Hello team,

I am exploring fit for NotsipBook, a working, not-yet-publicly-launched verification-gated network for clinicians, healthcare organisations, NGOs and medical students. We are preparing a focused discovery plan and will separate implemented features from adoption, revenue, clinical outcomes, regulatory status and compliance claims that are not yet substantiated.

Could you advise whether this stage fits your current mandate and what evidence of demand, team commitment and business-model validation you expect before an application?

This is an exploratory, nonbinding inquiry only.

Kind regards,  
NotsipBook founder

## 6. Agent / ambassador expression-of-interest brief

**Purpose:** identify interested clinicians, medical students and health-technology community members who may share founder-approved information and provide product feedback.

**Status:** expression of interest only. This is not a job offer; no compensation, commission, equity, employment or future role is promised. Any later arrangement requires separate founder approval, written scope, budget and terms.

**Possible activities:** share approved information; identify relevant communities; suggest educational content; provide usability feedback; report inaccurate claims; direct questions to the approved interest route.

**Boundaries:** no patient-data collection; no shared passwords/account access; no clinical advice on behalf of NotsipBook; no unapproved regulatory, compliance, clinical-effectiveness or partnership claims; no fundraising, contracts, spending or promises on the founder’s behalf.

### Application questions
1. Preferred public name and safe contact method (no government ID or bank details).
2. Country/city and languages.
3. Role or relationship to healthcare/health technology (optional).
4. Which professional/student communities can you legitimately reach, and how?
5. What would you do in the first 30 days to gather feedback or share approved information?
6. Relevant community, communication, content or event experience.
7. Weekly availability and time-zone constraints.
8. Agreement not to collect patient information or make unapproved claims.
9. Conflicts of interest or restrictions on representing other organisations.
10. Support/training needed to contribute responsibly.
11. Consent to be contacted about this expression of interest, with clear notice that it is not an employment offer.

Do not request patient information, passwords, identity documents, bank details or payment information at the initial stage.

## 7. Organic YouTube / Instagram / Facebook campaign — DRAFTS ONLY

### Post 1 — A professional space for the medical community
**Caption**

Healthcare professionals learn, communicate and collaborate across many settings. NotsipBook is preparing for its next stage: a verification-gated professional community designed for the medical community, including clinicians, healthcare organisations, NGOs and medical students.

We are gathering feedback on the professional workflows that matter most. Follow for updates. Please do not post patient-identifying information in comments.

**20-second script**
- 0–4s: “Medical work is collaborative.”
- 4–9s: Show approved product screens or clearly fictional mockups only.
- 9–15s: “Professional community. Collaboration. Learning.”
- 15–20s: “NotsipBook is preparing for its next stage. Follow for updates.”

### Post 2 — Built around professional workflows
**Caption**

The medical community is diverse: clinicians, healthcare teams, NGOs and students have different professional needs. As NotsipBook prepares for public launch, we want to learn which communication and learning workflows matter most.

What professional workflow would you most want a verified community to support? Keep comments general—no patient cases or identifying details.

**25-second script**
- 0–5s: “What makes a professional community useful?”
- 5–12s: Cards: “Trusted identity”, “Useful collaboration”, “Learning together”.
- 12–20s: Show a non-sensitive walkthrough or fictional UI.
- 20–25s: “Share general workflow feedback—never patient information.”

### Post 3 — Interested in contributing?
**Caption**

NotsipBook is preparing an expression-of-interest process for people interested in sharing accurate information and offering product feedback. We will publish official details only after the contact route and scope are confirmed. No roles or compensation are being promised at this stage.

Please do not send identity documents, passwords, bank details or patient information.

**20-second script**
- 0–5s: “Interested in health-tech community building?”
- 5–12s: “We are preparing a transparent expression-of-interest process.”
- 12–17s: “Clear scope. Responsible communication. Privacy first.”
- 17–20s: “Details will follow through the official NotsipBook channel.”

### Platform-specific guidance
- **YouTube Shorts:** vertical edit with captions; no link until the canonical URL and approved interest route are confirmed.
- **Instagram Reels:** use the same approved edit; no patient imagery, clinical claims or unapproved partner logos.
- **Facebook:** use Post 1 or 2 with a short native video once an authorized Page publishing route is connected.
- **After the release gate:** one post and one short video per week for a three-week organic test. Track qualified feedback and relevant inquiries, not vanity metrics. No paid promotion.

## 8. Connected publishing-account check — 23 October 2026

- **YouTube/vidIQ:** authenticated as `danpistondedieumuhanuzi@gmail.com`; the connected-channel list is empty. This does not verify that the intended NotsipBook channel is connected.
- **Instagram/vidIQ:** connected-account list is empty.
- **Facebook:** no Facebook publishing connector is available in the current tool inventory.
- **Decision:** no content was published or scheduled. Connect/authorize the intended accounts, verify permissions and destination URL, and approve the exact post/account/caption before publication.

## 9. Production status — release blocker

Read-only Vercel provider inspection at approximately **11:56 Kigali time, 23 October 2026**:
- New project ID: `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`, account `notsip9@gmail.com`.
- Project metadata reports `live: false`. Its latest deployment is **CANCELED**; the most recent **READY** deployment is preview-only (`target: null`). The production-target deployment is still older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- `notsipbook-ten.vercel.app` is on the new project; canonical `notsipbook.vercel.app` remains attached to the old project. No domain change or deletion was attempted.
- The current master-status live check at 09:11 UTC on 23 October recorded anonymous `/api/v1/auth/session` responses through preview and temporary production alias that still included TURN authentication fields in five ICE-server entries. Values were not retained. This is a critical release blocker; re-test the actual serving origin and do not promote or move the canonical domain until the anonymous response is sanitized and authenticated two-device calling passes.
- Railway status, environment inventory, deployment list, logs and metrics could not be refreshed because the connector requested interactive input. Treat the previous Railway status as historical, not current.

## 10. Founder facts required before applications

Do not invent or infer:
- Legal entity name, incorporation country/date and registration status.
- Founder/team roles, technical co-founder status and actual weekly commitment.
- Official contact email/domain and public social profiles.
- User interviews, pilot interest, waitlist, usage, retention, revenue or paying customers; if none, state none.
- Business-model assumptions, target buyer, pricing hypothesis and cost model.
- Prior grants, investments, cloud credits and programme conflicts.
- Availability, working language, travel and participation constraints.
- Product boundaries: implemented versus tested workflows; privacy/security/regulatory position only where evidence exists.

## Execution record

No applications submitted; no investor/institution/candidate contacted; no messages sent; no posts published; no agents hired; no offers or binding terms made; no payments, ads or production changes. This report is a review draft, not proof of application eligibility or a partner relationship.
