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
- **Official call:** https://www.undp.org/rwanda/blog/call-applications-pan-african-timbuktoo-launchpad-healthtech-startups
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

- **YouTube/vidIQ:** authenticated as `[founder account email redacted]`; the connected-channel list is empty. This does not verify that the intended NotsipBook channel is connected.
- **Instagram/vidIQ:** connected-account list is empty.
- **Facebook:** no Facebook publishing connector is available in the current tool inventory.
- **Decision:** no content was published or scheduled. Connect/authorize the intended accounts, verify permissions and destination URL, and approve the exact post/account/caption before publication.

## 9. Production status — release blocker

Read-only Vercel provider inspection at approximately **11:56 Kigali time, 23 October 2026**:
- New project ID: `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`, account `[founder account email redacted]`.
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


---

## Daily refresh — 24 October 2026

### Official funding and deadline changes
- **timbuktoo HealthTech LaunchPad remains the best immediate route:** official UNDP page checked today says rolling applications, with the next cohort planned for December 2026 and exact dates still unannounced. Eligibility is MVP/prototype, committed founding team, defined healthcare challenge and scalability. Benefits are up to 12 months of hybrid incubation, mentors, ecosystem and investment-readiness support—not a guaranteed cash grant or investment. The current call does not state an application fee; travel is not automatically covered. Official call: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbuktoo-launchpad-healthtech-startups. Application form linked by the official page: https://airtable.com/appYbpSCCV1VosC1M/pagMQfKHj9mIYPFyN/form
- **Villgro MORE HEALTH for Africa Cohort 3 is listed in Villgro's Open Calls index**, but the official cohort page requires approximately US$300k annual revenue, reach of 100,000 people, a dedicated team and a plan to raise US$1M+ in the next year; it advertises grants up to €80k and displays no closing date. Low fit unless every threshold can be substantiated. Official page: https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- **coElevate closes 31 October 2026 (West Africa Time)**, but its West African geographic scope and WASH/pharmaceutical R&D focus do not fit NotsipBook. Do not prioritize.
- WHO AFRO/TDR Impact Grants (15 September 2026), WHO/IBP SPARK (9 October 2026), Rwanda iAccelerator Phase 7 (30 April 2026), and Wellcome's Infectious Disease Clinical Trial Development Award (July 2026) are closed. I did not verify another open, no-fee direct grant with a clear fit for this product.
- Current official references: Cloudflare startup credits https://www.cloudflare.com/startups/; AWS Activate https://aws.amazon.com/it/startups/credits/; Google Cloud Start https://cloud.google.com/startup/pre-funded; Microsoft for Startups https://learn.microsoft.com/en-us/startups/benefits; Railway pricing https://docs.railway.com/pricing/plans; Cloudflare R2 pricing https://developers.cloudflare.com/r2/pricing/.

### Cloud-credit caveats
- Cloudflare's current page advertises US$10k Tier 3 credits, but its general eligibility list and Tier 3 funding description appear inconsistent about recent funding. Confirm directly; the page also requires a company within 10 years, active product, public website/social presence, first-time application and matching business-domain email.
- AWS Founders offers up to US$5k (starting at US$1k), subject to company age, pre-Series B, paid-tier AWS account and credit-history conditions.
- Google Cloud Start offers US$2k for 12 months but requires a company founded within 24 months, working MVP, clear business model, plans for qualifying venture funding and no prior credits beyond free trial.
- Microsoft for Startups provides US$200 initial credits and up to US$150k over time based on progress and usage.
- Railway's current public docs show Free $0/month with $1 resource allowance, Hobby $5/month with $5 included, and Pro $20/month with $20 included; actual account plan and bill were not accessible. R2's Standard free tier is 10 GB-month and 1M/10M Class A/B operations monthly, with free egress. None of these findings authorizes migration or spending.

### Current connected-account and repository checks
- vidIQ reports authenticated account [founder account email redacted] and zero connected YouTube channels. Instagram connected-account list is empty. No Facebook publishing connector is available. No content was published or scheduled.
- GitHub confirms PR #29 contains only the growth research report and operations master status. Separate PR #30 records the latest operational audit: https://github.com/notsip9/NotsipBook/pull/30. The repo is notsip9/NotsipBook.
- Vercel new project still reports live=false. Latest deployment dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft is CANCELED; latest READY deployment dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym is preview-only on commit ebd09b9d16e5325cbc043e7bb4221c18a33baa30. Production-target deployment remains the older bf01c86cc91a7132b5232d2c63c824d7be6bb273. New-project domain inventory contains only notsipbook-ten.vercel.app; canonical domain is absent. Reading the old project was blocked by a 403 scope/reauthorization requirement, so its current assignment was not freshly confirmed.
- PR #30's current audit reports that anonymous session responses still exposed TURN authentication fields on 24 October. Do not copy or log values. Keep production promotion and canonical-domain cutover blocked until the actual serving origin is verified clean and authenticated two-device calling passes. A fix in source or passing CI does not prove the live endpoint is fixed.
- Railway provider tools required interactive input and could not refresh health in this scheduled run; current Railway health remains unconfirmed.

### Next actions
1. Resolve and verify anonymous TURN-field exposure at the actual serving origin; coordinate with the owner of PR #25/#30 and do not promote the preview.
2. Restore non-interactive Railway read access, then check health, deployment, logs and media integrity.
3. Prepare the timbuktoo application facts from verified founder/team/company information; no submission claim until the portal confirms success.
4. Keep outreach, ambassador recruitment and social content as drafts until founder approval and authorized accounts are available.

No application was submitted, no investor/partner/candidate was contacted, no message was sent, no post was published, and no infrastructure, domain, budget or production data was changed.


---

## Daily refresh — 25 October 2026

### Official opportunity changes / confirmation
- **Best immediate route remains UNDP timbuktoo HealthTech LaunchPad:** rolling applications; Cohort 2 planned for December 2026, exact dates unannounced. Eligibility: Africa-based/targeting HealthTech startup, MVP/prototype, committed founding team, defined healthcare challenge and scalability. It offers incubation, mentorship, ecosystem access and investment-readiness support; it is not a guaranteed cash grant. No application fee is stated on the current call; verify participation/travel costs. Official call: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbuktoo-launchpad-healthtech-startups ; application form: https://airtable.com/appYbpSCCV1VosC1M/pagMQfKHj9mIYPFyN/form
- **Villgro MORE HEALTH for Africa Cohort 3** remains in the official Open Calls index, with no closing date shown on the cohort page. Advertised grant ceiling is €80,000, but stated requirements include approximately US$300k annual revenue, demonstrated reach of 100,000 people, a dedicated team and a plan to raise US$1M+ next year. Poor fit without substantiation. https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- **coElevate / SFH Access Catalytic Fund** deadline 31 October 2026 (West Africa Time), but geographic and sector scope do not fit NotsipBook. **WHO AFRO/TDR Impact Grants** closed 15 September 2026; **Google for Startups Accelerator: Africa** closed 18 March 2026. Do not spend effort on closed or ineligible routes.
- **Investors:** Seedstars Africa Ventures' published criteria favour post-revenue companies with demonstrated growth and initial checks of US$250k–2M; Launch Africa Ventures favours commercial pilots and recurring revenue. Defer until evidence supports stage fit. https://www.seedstars.com/funds/africa-ventures/ ; https://www.launchafrica.vc/faqs/

### Cloud and low-cost hosting update
- Cloudflare for Startups currently advertises US$10k Tier 3 credits. Its page contains inconsistent-looking general versus Tier 3 funding criteria; clarify eligibility. Requires public website/social presence, business-domain email, first-time application and company-age criteria; credits last one year and overages may be billed. https://www.cloudflare.com/startups/
- AWS Activate Founders starts at US$1k and selected applicants may receive up to US$5k; Portfolio tier advertises up to US$200k with an Activate Provider Org ID. https://aws.amazon.com/it/startups/credits/
- Google Cloud Start offers US$2k for 12 months to eligible pre-funded startups founded within 24 months, with working MVP, clear model, planned venture funding and no prior credits beyond free trial. https://cloud.google.com/startup/pre-funded
- Microsoft for Startups offers up to US$200 initially, with up to US$150k over time tied to verified progress and sustained usage; do not create unnecessary spend to qualify. https://learn.microsoft.com/en-us/startups/microsoft-for-startups/getting-started-mfs
- Vercel for Startups advertises up to US$30k for one year but requires approved partner affiliation/proof, Series A or earlier, matching company email/site, payment method and a funding-window condition. https://vercel.com/startups/credits
- Railway public docs list Free ($0 with $1 resource allowance), Hobby ($5/month with $5 included) and Pro ($20/month with $20 included); actual account plan/invoice is not accessible here. https://docs.railway.com/pricing
- No credits applied for, no migration, plan change or spend authorized.

### Current production/publishing facts
- New Vercel project `notsipbook` reports `live=false`; latest deployment is CANCELED; latest READY deployment is preview-only on commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`; production target remains older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- New project domain inventory contains `notsipbook-ten.vercel.app` only. A fresh read-only check of the old Vercel account confirms `notsipbook.vercel.app` is still attached to old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`.
- Issue #26 remains open. Its latest documented live reproduction on 23 October showed anonymous session output including TURN authentication fields. This run did not repeat the raw request; do not claim the issue is fixed or newly reproduced. Production promotion and canonical-domain cutover remain blocked until a fresh safe check proves anonymous responses omit TURN username/credential/credentialType and authenticated two-device calling passes. https://github.com/notsip9/NotsipBook/issues/26
- Railway tools remain non-interactive-blocked, so current Railway health/logs/metrics are unconfirmed.
- vidIQ account `[founder account email redacted]`: zero connected YouTube channels. Instagram connected-account list empty; no Facebook publishing connector available. No content was published or scheduled.
- Existing investor/partner outreach drafts, ambassador brief/questions and social captions/scripts remain draft-only. No contact, application, hiring, offer, payment or ad spend occurred.

### Next actions
1. Resolve and verify issue #26 at the serving origin.
2. Restore Railway read access and check health/media integrity.
3. Complete timbuktoo application facts using verified founder/company information; do not submit until required facts are known and founder approval is in place.
4. Hold public campaign until production gates and publishing account authorization are verified.

---

## Weekly refresh — 26 October 2026

### Priority opportunity pipeline (official pages rechecked 26 October)
1. **MIT Solve — 2027 Global Health Challenge.** Accepting solutions; deadline 6 November 2026 at 12:00 EST (19:00 Kigali). It seeks technology-driven, human-centred solutions, including support for frontline health workers and continuity of care. All selected Solver teams receive a US$10,000 grant; the page separately says selected Global Health teams receive additional prize funding guaranteeing at least US$25,000 for each selected Health team. Confirm the award mechanics before budgeting. Fit is conditional: NotsipBook is a working development build but not publicly launched, and no measured clinical outcomes, institutional adoption, or traction should be claimed. Next step: define a narrow workforce/community use case and evidence-backed implementation plan before applying. Official page: https://solve.mit.edu/index.php/challenges/2027-global-health-challenge
2. **UNDP timbuktoo HealthTech LaunchPad.** Rolling applications; Cohort 2 planned for December 2026, exact dates TBA. Eligible startups must be based in Africa or target African healthcare markets, have an MVP/prototype and committed founding team, address a defined healthcare/value-chain challenge, and show growth potential. Benefits are incubation, mentoring, network and investment-readiness access; the call does not guarantee a cash grant or investment. No application fee is stated on the call; confirm any travel/participation costs. Fit is high-priority only if founder/team and validation facts can be supplied accurately. Official page: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbuktoo-launchpad-healthtech-startups
3. **EF Hult Prize 2026/27.** The official registration page is available. Teams must have 2–4 members, all currently enrolled in a degree-seeking university/college programme, and each at least 18 by 28 February 2027. The current registration page uses 28 February 2027 as the age cutoff; some help pages contain older cycle dates, so confirm the final submission deadline in the portal before planning. Prize competition, not guaranteed grant or runway. Potential fit if an eligible student team can be assembled. Official registration: https://www.hultprize.org/register
4. **Villgro Africa incubation.** Rolling applications. Published criteria include a multidisciplinary collaborative team, problem-solution and product-market fit, MVP, validated demand, clear revenue model, one full-time founder and a technical co-founder. Fit remains conditional; validate demand and team criteria first. Official page: https://villgroafrica.org/innovators/apply-now/
5. **coElevate / SFH Access Catalytic Fund 2, Cycle 2.** Official page says applications close 31 October 2026 (West Africa Time), reviewed on a rolling basis. It offers US$5,000–10,000 milestone-linked catalytic capital in tranches and lists 10–20% equity. The active cycle is for registered West African ventures in WASH and Pharma R&D, with PharmaTech and NCD applications also considered. **Not a fit on current facts:** Rwanda is outside the stated geography and NotsipBook's professional-community platform is outside the primary focus. Do not apply or accept terms. Official page: https://coelevate.sfhaccess.com/
6. **HealthTech Hub Africa.** Kigali-based hybrid pan-African accelerator. Its current published growth-startup criteria include African registration, African founders, one of four priority themes (virtual health, virtual care, data-driven decision-making, climate and health), measurable health benefits and impact monitoring. No current cohort deadline was verified. Fit is conditional/weak until NotsipBook has a measured, validated health-workforce use case. Ask about future cohort scope only after founder approval. Official page: https://thehealthtech.org/the-accelerator/
7. **Rwanda NHIC innovation intake / Medtronic LABS Turambe.** NHIC provides a “Have a health innovation? Submit it” route but no public grant amount or deadline was verified. Medtronic LABS' Rwanda work focuses on digital health systems, referral/follow-up and community/facility care. These are exploratory strategic routes, not confirmed pilots or funding. Initial concept should be non-clinical and avoid patient-data integration. Sources: https://nhic.moh.gov.rw/datasets and https://www.medtroniclabs.org/programs/rwanda/
8. **Refugee-led support.** No open 2026 UNHCR Refugee-led Innovation Fund call was verified. Its criteria require an existing team-led organization with collective leadership, community recognition and an implementation track record; registered and unregistered organizations may qualify, but individual applicants are not eligible. The 2026 TEF Entrepreneurship Programme (deadline 1 March 2026), Aguka 2026 (deadline 11 January 2026), and Africa's Business Heroes 2026 (deadline 7 May 2026) are closed; the ABH official site says the 2027 cycle will open in the new year but no date is confirmed. Track future official calls rather than assume eligibility. Sources: https://www.unhcr.org/innovation/refugee-led-innovation-fund/ ; https://www.tonyelumelufoundation.org/press-releases/apply-tef-entrepreneurship-programme-2026 ; https://www.tonyelumelufoundation.org/press-releases/launch-of-2026-aguka-ideation-programme ; https://africabusinessheroes.org/fr/form/timeout/application

### Credits, hosting, investors
- **Cloudflare for Startups:** current official page advertises US$10,000 for Tier 3 bootstrapped/self-funded startups under US$1M raised, with larger tiers for partner-backed companies. The page also includes general funding-timing criteria that need clarification for a bootstrapped applicant. Requires a technology product, public website, public LinkedIn/X/GitHub presence, for-profit status, business-domain email, company-age criteria, and first-time approval. Credits expire after one year; a payment method is required and overages may be billed. Cloudflare is already in use; no reconnection or migration. https://www.cloudflare.com/startups/
- **AWS Activate Founders:** US$1,000, with selected startups potentially eligible for up to US$5,000; self-funded, functioning company website, founded within 10 years and new to Activate credits. Credits are not cash; do not migrate the current stack for credits. https://aws.amazon.com/aws-startups/learn/applying-for-aws-activate-credits-a-step-by-step-guide/
- **Google Cloud Start:** US$2,000 for 12 months; requires a digital-native startup, working MVP, clear business model, plans to seek venture funding soon, founded within 24 months and no prior Google Cloud credits beyond the free trial. Eligibility and prior-credit history are unknown. https://cloud.google.com/startup/pre-funded
- **Microsoft for Startups:** up to US$200 in initial credits and potentially up to US$150,000 over time based on business verification, adoption and sustained usage; not cash and not a guaranteed upfront grant. Do not create unnecessary Azure spend to unlock credits. https://learn.microsoft.com/en-us/startups/standard-benefits/getting-started-microsoft-for-startups
- **Vercel:** official terms updated 19 October 2026 continue to restrict Hobby plan use to personal/non-commercial purposes. The new NotsipBook team remains on Hobby. Resolve plan suitability before commercial public launch; no upgrade or spending occurred. https://vercel.com/legal/terms and https://vercel.com/changelog/updates-to-hobby-and-pro-terms-of-service
- **Investors:** Launch Africa Ventures' official site describes a pan-African Seed/pre-Series A investor and provides a pitch route; no public deadline or guaranteed intake. Fit should be assessed after team, validated demand, revenue model and first-segment evidence are confirmed. Novastar and Seedstars remain watchlist targets, not contacted. https://www.launchafrica.vc/ and https://www.seedstars.com/funds/africa-ventures/

### Outreach and content controls
- Add a draft-only MIT Solve fit inquiry and HealthTech Hub Africa future-cohort fit inquiry; do not send. Existing timbuktoo, NHIC, hospital/UGHE and investor drafts remain unsent.
- Keep the existing organic calendar, three short-video scripts, captions, creative briefs and transparent ambassador expression-of-interest form draft-only. No publishing until the founder approves the exact creative and the intended account is authorized.
- Live vidIQ account check on 26 October: authenticated as `[founder account email redacted]`, zero YouTube channels, zero Instagram accounts; no Facebook publishing connector is available. No posts were published or scheduled.
- Do not promise jobs, payment, commission or equity; do not collect sensitive applicant data. No investor/partner/candidate contact, application, reply, hiring, offer, ad spend or payment occurred.

### Next actions
1. Resolve the live anonymous ICE-field exposure before promotion or domain migration.
2. Confirm the intended founder/team/legal-entity facts and validation evidence before any grant application.
3. Prioritize MIT Solve only if a defensible use case and evidence pack can be completed before 6 November; check Hult Prize eligibility before investing application effort.
4. Keep current architecture and accounts; no cloud migration or paid upgrade for credits.


---

## Provider and opportunity verification — 26 October 2026, 11:24 Kigali

### Time-sensitive application: MIT Solve 2027 Global Health Challenge
- **Status/deadline:** accepting solutions; deadline **6 November 2026, 12:00 EST / 19:00 Kigali**.
- **Fit:** the official challenge allows prototype-stage solutions, including a working initial version that may still be gathering user feedback. It prioritizes equitable care, continuity of care and support for frontline health workers. NotsipBook may be relevant only if the application clearly defines a specific health-workforce collaboration/learning problem and a credible plan to test it; do not claim clinical outcomes, hospital adoption or user traction without evidence.
- **Funding:** all selected Solver teams receive a US$10,000 grant; the page also states selected Global Health teams are guaranteed at least US$25,000 through the Collegium prize. Do not treat this as a guaranteed award for applicants; confirm award mechanics if selected.
- **Fee/deadline caveat:** no application fee is displayed on the challenge page. Apply only if the founder facts and evidence can be assembled truthfully before the deadline.
- **Official application:** https://solve.mit.edu/index.php/challenges/2027-global-health-challenge
- **Go/no-go evidence pack:** founder/team roles and time commitment; legal entity and country status; clear target users and problem statement; feature demo on a safe non-production account; what is implemented versus tested; any user interviews/usability results (or explicitly none); business model hypothesis; data/privacy safeguards that can be evidenced; pilot plan using synthetic data; and realistic time/budget. No application was submitted.

### Additional official partner/investor routes
- **Africa Health Ventures:** current official site describes a pan-African seed-stage healthcare fund focused on scalable health businesses, not pilots. The application is an expression-of-interest form asking for founder contact, startup name, website, pitch-deck link and domicile. No deadline or standard ticket size was found on the public page. Fit is a watchlist item until the company/team, scalable use case and demand evidence are ready. Official page: https://africahealthventures.com/ ; application form: https://form.jotform.com/232411567805556
- **HealthTech Hub Africa (HTHA):** its current accelerator page describes African-registered, African-founder growth startups, priority themes (virtual health, virtual care, data-driven decision-making, climate and health), and measurable health benefits with impact monitoring. It advertises peer learning, public-sector introductions, mentorship and some pro-bono tech/advisory support; no current cohort deadline or guaranteed direct grant was verified. Consider a future-cohort/fit inquiry, not a claimed pilot. Official page: https://thehealthtech.org/the-accelerator/ ; partner interest form: https://thehealthtech.org/partners/apply/
- **NHIC:** the official Ministry of Health site has a health-innovation intake form; no award amount or deadline is published on the intake page. Treat it as an innovation submission/review route, not a grant or pilot guarantee. https://nhic.moh.gov.rw/datasets
- **EF Hult Prize 2026/27:** current registration page says teams must have 2–4 members, all enrolled in a degree-seeking university/college programme, and all at least 18 by 28 February 2027. Official help pages still show some older 2026-cycle dates, so the final 2026/27 submission deadline was not treated as confirmed here. Secondary route only if a fully eligible student team is available. https://www.hultprize.org/register

### Draft-only outreach additions — NOT SENT

**Africa Health Ventures — stage-fit inquiry**

Subject: Stage-fit question — NotsipBook, Rwanda

Hello Africa Health Ventures team,

I am assessing fit for NotsipBook, a working but not-yet-publicly-launched verification-gated professional community platform for clinicians, healthcare organisations, NGOs and medical students. We are separating implemented functionality from adoption, revenue, clinical outcomes and institutional relationships that have not been verified. Could you advise what evidence of demand, team commitment and business-model validation you expect before an early-stage healthcare venture submits a funding expression of interest?

This is an exploratory, nonbinding inquiry and does not presume investment or partnership.

Kind regards,  
NotsipBook founder

**HealthTech Hub Africa — future-cohort/partner fit inquiry**

Subject: NotsipBook — fit for future HealthTech Hub Africa opportunities

Hello HealthTech Hub Africa team,

I am reviewing whether NotsipBook may fit your future startup-network or accelerator opportunities. It is a working but not-yet-publicly-launched professional community platform; we are not claiming public-sector integration, measured health outcomes or an existing partnership. Our possible focus is professional collaboration and learning workflows, and we would need to validate the use case and impact measures before proposing a pilot.

Could you point us to the appropriate eligibility criteria for a future cohort or a preliminary fit discussion? Any demonstration would use synthetic data only and would not require patient records or clinical-system access.

Thank you,  
NotsipBook founder

These drafts have not been sent. No investor or institution was contacted.

### Current provider/publishing verification
- **Vercel new account/project:** latest deployment dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft is CANCELED; latest READY deployment dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym is preview-only on commit ebd09b9d16e5325cbc043e7bb4221c18a33baa30; production target remains older commit bf01c86cc91a7132b5232d2c63c824d7be6bb273. New project domain list contains only notsipbook-ten.vercel.app.
- **Canonical domain:** notsipbook.vercel.app is still verified on the old project prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq under the old account. No cutover or deletion was attempted.
- **Security gate:** issue #26 remains open. Last documented live reproduction was 23 October; this run did not repeat the raw request. Do not infer remediation from source changes or CI alone. Keep production promotion blocked until a fresh safe response check and authenticated two-device calling pass.
- **Railway:** project discovery returned an interactive-input requirement; current service health, deployment, logs, metrics and media integrity are unconfirmed.
- **YouTube/Instagram/Facebook:** vidIQ is authenticated as [founder account email redacted] with zero authorized YouTube channels; Instagram account list is empty; no Facebook publishing connector is available. Nothing was published or scheduled.
- No credit application, infrastructure migration, paid plan change, spending, external contact, hiring, offer or ad purchase occurred.

### Next actions
1. Decide within 48 hours whether the MIT Solve application can be supported by a truthful evidence pack before 6 November; otherwise defer rather than submit unsupported claims.
2. Complete the timbuktoo founder/team/business fact pack.
3. Keep HTHA, NHIC and investor outreach draft-only until founder approval.
4. Maintain the production release hold and reconnect authorized Railway read access before claiming current backend health.


---

## Official research refresh — 27 October 2026

### Time-sensitive priority: MIT Solve 2027 Global Health Challenge
- **Deadline:** 6 November 2026, 12:00 EST (**19:00 Kigali time**).
- **Status:** Accepting solutions on the official page.
- **Stage:** The challenge page explicitly includes prototype-stage solutions. NotsipBook's fit is conditional: the application must focus on a concrete frontline-workforce, continuity-of-care or administrative-barrier problem, not generic networking alone.
- **Funding:** All selected Solver teams receive a US$10,000 Solve grant; selected Global Health teams are guaranteed at least US$25,000 through the Collegium Prize. Do not assume the figures are additive without confirmation. The programme also offers nine months of support and access to a pool of prize funding; selected teams should budget for participation and potential in-person events.
- **Fee:** No application fee is stated on the official page; verify application terms before submission.
- **Official application:** https://solve.mit.edu/index.php/challenges/2027-global-health-challenge
- **Truthful NotsipBook framing to test, not a claim of impact:** a verification-gated professional community intended to support collaboration and learning among clinicians, healthcare organisations, NGOs and medical students. Proposed validation questions could include whether intended users can find appropriate verified peers, coordinate professional workflows and access relevant learning with less friction. These are hypotheses, not measured outcomes. A credible application needs actual founder/team facts, a defined target group, evidence of user discovery, a feasible pilot/evaluation plan and clear privacy boundaries.

### timbuktoo HealthTech LaunchPad
- UNDP's official call remains open on a rolling basis for Cohort 2 planned for December 2026; exact dates are unannounced.
- Eligible teams need an Africa-based or Africa-targeting health-tech product, a prototype/MVP, committed founding team, defined healthcare problem and scalability.
- Support is incubation, mentorship, ecosystem access and investment readiness; **no grant or investment is guaranteed**. In-person travel is not automatically covered.
- Official call: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups
- Application form: https://airtable.com/appYbpSCCV1VosC1M/pagMQfKHj9mIYPFyN/form

### Cloud credits and low-cost hosting
| Route | Officially advertised offer | Conditions / decision |
|---|---|---|
| Cloudflare for Startups | US$10,000 Tier 3 credits | Current page says bootstrapped/self-funded and under US$1M raised, with no minimum funding requirement. Check full application terms. https://www.cloudflare.com/startups/ |
| AWS Activate Founders | Starts at US$1,000; selected eligible applicants up to US$5,000 | Pre-Series B, founded within 10 years, paid-tier AWS account and credit-history conditions. Portfolio tier up to US$200,000 requires an Activate Provider Org ID. https://aws.amazon.com/it/startups/credits/ |
| Google Cloud Start | US$2,000 for 12 months | Working MVP, clear model, plans to seek venture funding soon, founded within 24 months and no previous credits beyond free trial. https://cloud.google.com/startup/pre-funded |
| Microsoft for Startups | US$200 initial credits; up to US$150,000 over time | Eligibility/business verification and sustained usage apply; payment information is required and subscription may become pay-as-you-go after credits expire or are used. Set spend controls before use. https://learn.microsoft.com/en-us/startups/microsoft-for-startups/application |
| Vercel for Startups | Up to US$30,000 flexible commitment for one year | Requires approved partner affiliation, company website/email, Series A or earlier and application timing relative to latest funding. Clarify eligibility if bootstrapped/unfunded. https://vercel.com/startups/credits |
| Railway | Published Hobby minimum US$5/month; Pro minimum US$20/month | Usage over included amounts can be billed. Current account bill and service health were not confirmed in this automation; retain current stack pending measurements. https://railway.com/pricing |

No credit application, migration, paid upgrade or spending occurred.

### Investor and institutional routes
- **Africa Health Ventures:** seed-stage African healthcare ventures, scale-oriented, no public deadline or standard cheque size confirmed. Official page/application: https://africahealthventures.com/
- **Seedstars Africa Ventures:** initial investments published at US$250,000–US$2 million; prefers post-revenue businesses with demonstrated growth. https://www.seedstars.com/funds/africa-ventures/
- **Launch Africa Ventures:** early-stage African tech, with a strong preference for B2B/B2B2C, commercial pilots and meaningful recurring revenue; rarely invests pre-revenue. https://www.launchafrica.vc/faqs/
- **Rwanda discovery:** NHIC has an official innovation submission route; RHIA and RMA are relevant professional discovery routes; UGHE, King Faisal Hospital Rwanda and Partners In Health/Inshuti Mu Buzima are possible exploratory conversations only. No NotsipBook pilot, endorsement or partnership is confirmed. Begin with a short discovery/usability session using synthetic data only and written institutional permission.

### Ambassador and organic campaign status
- Existing drafts remain unchanged: nonbinding investor/partner outreach, ambassador expression-of-interest brief and questions, three organic social captions and short-video scripts.
- YouTube: vidIQ account authenticated as `[founder account email redacted]`, but no channels connected.
- Instagram: no connected accounts returned.
- Facebook: no publishing connector available.
- **Nothing published or scheduled.** Connect the intended accounts, verify permissions and destination URL, then obtain founder approval for the exact content/account.

### Production hold — fresh evidence
A fresh anonymous request to the canonical session endpoint on 27 October returned HTTP 200 with `authenticated:false`, six ICE-server entries, authentication fields on five, and `credentialType` on one. Values were not copied into this report. The preview and temporary hostname also showed authentication fields. The new Vercel project remains `live:false`; latest deployment CANCELED, latest READY deployment preview-only on `ebd09b9`, production target still on `bf01c86`, and canonical domain absent from the new project's domain list. Railway health and media integrity could not be refreshed because its tools required interactive input.

**Decision: release and public-marketing HOLD.** Identify and sanitize the actual serving API/proxy, then revoke/rotate the active TURN material exposed by the anonymous response and test authenticated two-device calls plus critical login/post/media/voice workflows. This is a fresh server-side exposure finding, not a claim that prior credential rotation was never performed.

### Execution record
No applications submitted, external messages sent, investors/institutions/candidates contacted, agents hired, offers made, payments initiated, ads purchased, content published, domains changed, credentials changed, or production infrastructure/data modified.


---

## Growth Desk refresh — 28 October 2026

### Best current route: MIT Solve 2027 Global Health Challenge
**Deadline: 6 November 2026, 12:00 EST / 19:00 Kigali time (UTC+2).** The official page remains open. The challenge is relevant only if NotsipBook can substantiate a specific healthcare-workforce or care-continuity problem and a feasible plan; general professional social networking alone may be a weak fit. The challenge accepts Prototype, Pilot, Growth and Scale stages, but not Concept stage for the Global Challenge. A functioning but not publicly launched product may fit Prototype if that accurately describes actual availability. Do not imply user traction or clinical impact without evidence.

Funding wording matters: selected Global Challenge Solver teams receive a US$10,000 grant, and the 2027 Global Health page says each selected Health team is guaranteed at least US$25,000 through additional Collegium prize funding. State this as a minimum for selected Health teams, not as a promised award or a sum available to every applicant. The page lists a >US$1M prize pool, a nine-month programme and an approximate 25-hour commitment; selected teams are also expected to attend Solver Orientation in Cambridge and Challenge Finals in New York. No application fee is stated on the official page; confirm any participation and travel costs.

Official page/application: https://solve.mit.edu/index.php/challenges/2027-global-health-challenge

### Other opportunities and exclusions
- **UNDP timbuktoo HealthTech LaunchPad:** rolling; submissions now considered for December 2026 Cohort 2 onward. Requires Africa-based/targeting startup, working MVP/prototype, committed team, clear healthcare problem and scale potential. Incubation/mentorship/investor readiness, not a guaranteed cash grant. https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups
- **Villgro MORE HEALTH for Africa Cohort 3:** official open-call index lists the call, but the cohort page has no visible closing date and high revenue/reach/team/fundraising thresholds; low priority unless every requirement is evidenced. https://villgroafrica.org/news-events/funding-calls/
- **coElevate Fund 2 Cycle 2:** closes 31 October 2026, but the active WASH/Pharma R&D cycle targets registered West African ventures; not a suitable fit for Rwanda-based NotsipBook. https://coelevate.sfhaccess.com/
- **Closed:** WHO AFRO/TDR Impact Grants deadline was 15 September 2026; Google for Startups Accelerator: Africa 2026 deadline was 18 March 2026.

### Cloud credits: updated official terms
- **Cloudflare for Startups:** up to US$350,000 across tiers; Tier 3 is US$10,000 with no minimum funding. However, the general eligibility checklist also requires a publicly accessible website, public social presence, a for-profit business email matching the domain, and funding within the last 12 months. Because NotsipBook is pre-public-launch and the production security gate is unresolved, do not assume eligibility or make the site public just to qualify. Clarify the interaction between the Tier 3 bootstrapped/self-funded rule and the general funding criterion. https://www.cloudflare.com/startups/
- **AWS Activate:** Founders begins at US$1,000; selected self-funded applicants may receive up to US$5,000. Portfolio tier offers up to US$200,000 with an Activate Provider Org ID. Paid-tier AWS account required. https://aws.amazon.com/it/startups/credits/
- **Google Cloud Start:** US$2,000 valid for 12 months; working MVP, clear business model, startup founded within 24 months and no previous Google Cloud credits beyond trial required. https://cloud.google.com/startup/pre-funded
- **Microsoft for Startups:** US$200 starter credits; up to US$150,000 may be available via the investor-network path. Eligibility, payment details and pay-as-you-go conversion must be checked; set spend controls. https://learn.microsoft.com/en-us/startups/microsoft-for-startups/application
- **Vercel for Startups:** up to US$30,000 flexible commitment, subject to approved-partner proof, first-time credit status, funding/timing rules and a payment method. https://vercel.com/startups/credits
- **Railway:** Free plan includes US$1 resource allowance for experimentation; Hobby US$5/month includes US$5 of usage; Pro US$20/month includes US$20 of usage, with overages. Retain current stack pending measured cost and reliability data. https://docs.railway.com/pricing

### Investor fit and partner discovery
- **Africa Health Ventures:** seed-stage African healthcare fund; explicitly says “scale, not pilots.” Watchlist; prepare a concise scale thesis and evidence before applying. https://africahealthventures.com/
- **Seedstars Africa Ventures:** initial US$250k–US$2m; prefers post-revenue companies with demonstrated growth. Defer until revenue/growth evidence exists. https://www.seedstars.com/funds/africa-ventures/
- **Launch Africa Ventures:** official FAQ prefers US$25k net MRR and 10%+ monthly growth; usually avoids pre-revenue companies absent transformational IP. Defer. https://www.launchafrica.vc/faqs/
- **Rwanda discovery routes:** NHIC offers a visit and dataset-access request route; RHIA and RMA can be considered for professional discovery. These are not confirmed pilot/funding programmes. UGHE, King Faisal Hospital Rwanda and Partners In Health/Inshuti Mu Buzima remain exploratory, uncontacted possibilities only. Use synthetic data and obtain written institutional permission for any demonstration. https://nhic.moh.gov.rw/ ; https://rhia.rw/ ; https://rma.rw/contact

### Draft outreach, ambassador recruitment and organic campaign
The existing tailored investor/partner outreach drafts, ambassador expression-of-interest brief and application questions, plus YouTube/Instagram/Facebook captions and short-video scripts remain available in this report. Keep them unpublished. No claims of traction, partnerships, regulatory status, compliance or clinical outcomes are authorized without evidence.

### Account and production check
- vidIQ account authenticated as `[founder account email redacted]`; zero YouTube channels connected. Instagram connected-account list empty. No Facebook publishing connector available. No content published or scheduled.
- Fresh Vercel metadata: new project remains `live:false`; latest deployment is CANCELED; latest READY deployment is preview-only on `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`; production target remains on older `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. New project lists `notsipbook-ten.vercel.app`; old project metadata lists canonical `notsipbook.vercel.app`.
- Last direct anonymous session-endpoint check recorded in the master status is 28 October 07:42 UTC and still showed ICE-server authentication fields in an unauthenticated response. This run did not repeat that raw request. Treat as unresolved; issue #26 remains open. Vercel grouped runtime-error query found no clusters in 24h, which does not clear the security issue. Combined-status queries for the inspected main and PR-head commits returned no status records.
- Railway inventory/status tools returned “User input required” in the non-interactive run; current Railway health, recent HTTP metrics/logs and media integrity remain unconfirmed.
- **Release hold remains:** sanitize the actual serving backend/proxy, verify anonymous responses expose ICE URLs only, then revoke/rotate affected TURN material and test authenticated two-device calls plus login/post/media/voice workflows. Inspect media storage read-only. Do not promote, cut over the canonical domain, delete the old project or launch public marketing before these gates pass.

### Execution record
No application submitted, external message sent, investor/institution/candidate contacted, agent hired, offer made, payment initiated, advertisement purchased, content published, domain/credential changed, production deployment performed, or production data mutated.


## Official-source refresh and action pack — 2026-10-29

### Decision-ranked funding routes
1. **MIT Solve — 2027 Global Health Challenge**: open until **6 November 2026, 12:00 EST / 19:00 Kigali**. Prototype-stage solutions can apply. The challenge prioritizes continuity of care, frontline health-worker support and equitable primary care; a general professional network alone is not enough. Solver teams receive US$10,000; selected Global Health teams receive additional Collegium funding guaranteeing at least US$25,000. Selection is not guaranteed. The published Solver commitment includes about 25 hours across nine months and four-day in-person events in Cambridge and New York; budget travel/participation costs before accepting a place. No application fee was identified on the official page.
   - Official call/application: https://solve.mit.edu/index.php/challenges/2027-global-health-challenge
   - Required truthful evidence pack: working product walkthrough using synthetic accounts/data; clearly stated current stage (prototype unless consistent availability can be proven); specific workforce/care-coordination problem; intended beneficiaries and Rwanda/Africa context; feasible privacy-first pilot plan; measurable process outcomes rather than claimed clinical outcomes; verified founder/team facts. Do not claim adoption, revenue, regulatory status, compliance, institutional partnerships or clinical effectiveness without evidence.
   - Proposed discovery test only (not a current pilot): a time-limited usability session with invited clinicians/medical students using synthetic workflows, no patient records and no clinical-system access; agree permission, scope, consent, success criteria and exit plan before running it.

2. **UNDP timbuktoo HealthTech LaunchPad**: rolling application for Cohort 2 (planned December 2026; dates TBA) and later cohorts. Eligible African health-tech startup with MVP, committed founding team, clearly defined healthcare challenge and scalability. Offers up to 12 months of hybrid incubation, mentoring and ecosystem access; no direct grant/investment is guaranteed. No application fee is stated; clarify travel/participation costs. Official call: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups. Application: https://airtable.com/appYbpSCCV1VosC1M/pagMQfKHj9mIYPFyN/form.

3. **Villgro Africa / MORE HEALTH for Africa Cohort 3**: listed as open in the official call index, but no closing date is displayed. Up to €80,000 grant is advertised. Published thresholds (approximately US$300,000 annual revenue, 100,000 people reached, dedicated team, plan to raise US$1M+ in the next year) make this a poor current fit unless evidence meets them. Official page: https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/.

4. **Not suitable now**: coElevate's 31 October cycle targets registered West African WASH/pharmaceutical R&D ventures, not a Rwanda-based general medical-community platform. Official call: https://coelevate.sfhaccess.com/.

### Credits and low-cost stack
- Cloudflare for Startups: up to US$350,000 across tiers; Tier 3 lists US$10,000 for bootstrapped/self-funded startups under US$1M raised. The page also requires a live public website, public social presence, a matching business-domain email and funding within the past 12 months, making eligibility unclear before launch. Credits are usage-based, not cash; post-credit charges can apply. https://www.cloudflare.com/startups/
- AWS Activate Founders: starts at US$1,000; selected self-funded applicants up to US$5,000. Paid-tier AWS account, founded within 10 years and other programme conditions apply. https://aws.amazon.com/it/startups/credits/
- Google Cloud Start: US$2,000/12 months for eligible MVP-stage startups founded within 24 months with a clear model and no previous credits beyond trial. https://cloud.google.com/startup/pre-funded
- Microsoft for Startups: up to US$150,000 Azure credits over time for eligible startups, tied to verified progress and usage. https://learn.microsoft.com/en-us/startups/benefits
- Vercel for Startups: up to US$30,000; requires approved partner affiliation/proof and a payment method; overage and expiry exposure must be understood. https://vercel.com/startups/credits
- Railway: Free $1 resource allowance/month; Hobby $5/month including $5 usage; Pro $20/month including $20 usage; overages are billed. https://docs.railway.com/pricing/plans
- Vercel Hobby is non-commercial personal use only; commercial use requires Pro or Enterprise. Check the actual NotsipBook team plan and terms before commercial launch. https://vercel.com/docs/limits/fair-use-guidelines#commercial-usage
- Recommendation: no migration, plan change or spending. Compare actual bills and architecture before choosing any credit route.

### Institutional discovery and investors
Potential discovery routes only; no open NotsipBook-specific pilot call, endorsement, partnership or grant was verified:
- National Health Intelligence Center: https://nhic.moh.gov.rw/ — official health-intelligence portal and dataset/visit request routes, not a confirmed startup pilot fund.
- Rwanda Health Informatics Alliance: https://rhia.rw/about-us/ — digital-health, interoperability and data-governance feedback.
- Rwanda Medical Association: https://rma.rw/contact — clinician-workflow feedback.
- University of Global Health Equity Innovation Center: https://ughe.org/innovation-center/ — academic feedback.
- King Faisal Hospital Rwanda: https://kfh.rw/contact/ — ask which team handles digital/workforce innovation discovery.
- Partners In Health / Inshuti Mu Buzima: https://www.pih.org/country/rwanda — possible workforce/learning discovery, not a confirmed pilot.
- Africa Health Ventures: https://africahealthventures.com/ — healthcare-focused early-stage investor; assess stage fit before applying.
- Seedstars Africa Ventures: https://www.seedstars.com/funds/africa-ventures/ — publishes US$250k–US$2M initial investments and explicitly prefers post-revenue businesses with demonstrated growth; deprioritize until demand/revenue evidence exists.
- Launch Africa Ventures: https://www.launchafrica.vc/faqs/ — published requirements include commercial evidence and substantial recurring revenue; later-stage watchlist only.

### Additional tailored investor drafts — NOT SENT
**Seedstars stage-fit inquiry**
> Subject: Stage-fit question — NotsipBook, Rwanda
>
> Hello Seedstars Africa Ventures team,
>
> I am checking stage fit for NotsipBook, a working but not-yet-publicly-launched verification-gated medical-community platform based in Rwanda. I see your published criteria emphasize products in strong demand and post-revenue companies with demonstrated growth. We do not want to imply revenue, traction or market validation that has not been verified.
>
> Would you recommend returning once we can substantiate demand and commercial evidence, or is there a suitable earlier-stage route to review? This is an exploratory, nonbinding inquiry only.
>
> Kind regards,  
> NotsipBook founder

**Africa Health Ventures stage-fit inquiry**
> Subject: Early-stage fit inquiry — NotsipBook
>
> Hello Africa Health Ventures team,
>
> I am exploring whether NotsipBook may fit your healthcare investment mandate. It is a working, not-yet-publicly-launched platform designed for professional communication, collaboration and learning across the medical community. We are not claiming institutional pilots, revenue, clinical outcomes or regulatory/compliance status that we cannot substantiate.
>
> Could you advise what evidence of team commitment, demand and business-model validation you require before considering a pre-launch company?
>
> This is an exploratory, nonbinding inquiry only.
>
> Kind regards,  
> NotsipBook founder

These drafts are for founder review only. No investor or institution has been contacted.

### Ambassador and campaign materials
- The existing expression-of-interest brief and 11 application questions remain in this report. They expressly promise no job, commission, equity, compensation or future role; require no patient data, passwords, ID documents or bank details; and prohibit unauthorized claims or spending.
- The existing three-post campaign and 20–25 second scripts remain draft-only. Use synthetic/mock screens only, no patient information, and no claim of launch/traction/partnership/compliance. Example caption: “NotsipBook is preparing for its next stage: a verification-gated professional community designed for the medical community. We are gathering feedback on the professional workflows that matter most. Please do not post patient-identifying information in comments.”
- Current publishing check: vidIQ authenticated as [founder account email redacted]; zero YouTube channels connected; zero Instagram accounts connected; no Facebook publishing connector. Nothing was published or scheduled.

### Production/release evidence — 2026-10-29
- Live GET /api/v1/auth/session on canonical and temporary Vercel hostnames returned HTTP 200 with authenticated=false and six ICE-server entries; five contained username/credential fields and one credentialType. Values were not retained. This confirms the anonymous TURN-field exposure remains active on both tested hosts.
- GET /api/health returned HTTP 200 on both hosts; database and Redis reported ready. This does not prove critical workflows work.
- New Vercel project still reports live=false; newest deployment is CANCELED; latest READY deployment is preview-only; production-target deployment remains on the older commit. Canonical domain is still listed on the old project. The new project's project metadata and domain-list endpoint disagree on default hostnames; no alias was changed.
- Railway inventory/status still requires interactive input; current service health/logs and media-volume integrity are unconfirmed.
- Release hold: identify the active API/proxy behind the hardcoded Railway origin, sanitize anonymous ICE configuration, then revoke/rotate affected TURN material and verify fresh anonymous responses plus authenticated two-device calls and login/post/media/voice smoke tests. Inspect media storage read-only. No deployment, credential, domain or production-data change occurred.


---

## Growth Desk official-source refresh — 2026-10-30

### 1. Decision-ranked funding and accelerator routes

#### A. MIT Solve — 2027 Global Health Challenge
- **Status/deadline:** accepting solutions; deadline **6 November 2026, 12:00 EST / 19:00 Kigali time (UTC+2)**.
- **Stage fit:** the official stage guide defines Prototype as a working initial version still receiving early feedback/testing; it may have few or zero users. A working but not publicly launched product can fit Prototype if that accurately describes availability. Do not select Pilot unless it has actually launched in at least one community.
- **Challenge fit:** the challenge asks how technology can make good health and quality care more equitable. NotsipBook should only apply if it can evidence a specific workforce communication, professional coordination, learning, or continuity-of-care problem; a generic social network claim is insufficient.
- **Funding:** all selected Global Challenge Solver teams receive a US$10,000 grant. The 2027 Global Health page says each selected Health team is guaranteed at least US$25,000 through the Collegium Prize; Solver teams receive an average of US$40,000 and have access to a prize pool exceeding US$1 million. These are awards for selected teams, not applicants. The programme is nine months, expects about 25 hours of participation, and includes four-day in-person events in Cambridge and New York.
- **Fee:** no application fee is displayed on the official challenge page; confirm any travel/participation costs.
- **Official application:** https://solve.mit.edu/challenges/2027-global-health-challenge
- **Decision:** best near-term route if the founder can assemble a truthful evidence pack before the deadline. Required evidence: legal entity and domicile; founder/team roles and availability; actual working demo; implemented vs tested feature distinction; any user research or explicitly none; specific target population/problem; business model hypothesis; measurable pilot plan using synthetic data; privacy/security controls only where evidenced; budget and scale assumptions.

#### B. 100x Impact Accelerator — 2027/28 cohort
- **Status/deadline:** applications open; close **2 November 2026**. The official page does not publish a closing time/time zone.
- **Eligibility:** for-profit and non-profit ventures worldwide, including health and social care. Requires a clearly evidenced problem, distinctive proposition, strong track record of adoption, validated outcomes and growth, capable team, and credible pathway to mass adoption.
- **Funding/support:** selected ventures receive **£150,000 catalytic grant funding**, a 16-week accelerator and a longer-term partnership with LSE research expertise and funder/adviser/peer connections. Potential follow-on funding is subject to fit and availability.
- **Fee:** no application fee is displayed on the official pages; confirm before applying.
- **Official application:** https://100ximpact.typeform.com/2728Eligibility
- **Decision:** low immediate fit on currently verified facts. NotsipBook is not yet publicly launched and no external adoption, validated outcomes, or growth figures have been verified. Do not apply by inventing traction; only reconsider if a documented, legitimate evidence base exists.

#### C. UNDP timbuktoo HealthTech LaunchPad
- **Status:** rolling applications; submissions are considered for the December 2026 Cohort 2 onward. Exact cohort dates are unannounced.
- **Eligibility:** African-based or Africa-targeting health-tech startup, working MVP/prototype, committed founding team, clear healthcare/value-chain problem, and growth potential.
- **Support/funding:** structured incubation for up to 12 months, including a three-month core curriculum, accredited incubator/ESO support, mentorship, ecosystem access and investment-readiness assistance. The current call does **not** promise a cash grant or investment.
- **Fee:** no application fee is stated on the official call; confirm travel/participation costs.
- **Official call/application:** https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups ; https://airtable.com/appYbpSCCV1VosC1M/pagMQfKHj9mIYPFyN/form
- **Decision:** strongest immediate fit to assess after MIT Solve; application remains unsubmitted.

#### D. Rwanda — Hanga Venture Ignite (important future grant route, currently closed to applications)
- **Official status:** RISA describes this as a direct-to-startup grant facility for early-stage Rwandan digital startups in two tiers. The current Innovate Rwanda programme page is marked **Ongoing**, but explicitly says **“Applications not open”** and “No cohort is currently accepting applications.” No current deadline or application fee is displayed.
- **Eligibility:** applicant must be a legal entity registered in Rwanda, operating for no more than five years from registration, developing/testing a clear digital innovation, demonstrating market/technical/team/financial viability, and able to provide financial-management information.
- **Tier distinctions:** Tier 1 is for ideation-stage startups with total revenue below US$10,000 and no fully developed product required. Tier 2 is for an MVP with initial revenue not exceeding US$50,000 annually. A working MVP with no revenue may not meet Tier 2's initial-revenue requirement; Tier 1 is aimed at ideation and may not fit an already-working platform.
- **Funding amount caveat:** the current official Innovate Rwanda page does not show grant amounts. A 19 August 2025 New Times report quoted up to US$50,000 for Tier 1 and US$100,000 for Tier 2; treat those amounts as historical reporting, not a confirmed current offer, until the official portal publishes the next call.
- **Official programme:** https://innovaterwanda.rw/en/programs/4
- **RISA overview:** https://www.risa.gov.rw/news-detail/opportunity-hanga-venture-ignite-1
- **Decision:** monitor for reopening; first verify NotsipBook's Rwanda legal registration date, revenue history and exact tier fit. Do not submit while the official portal says applications are closed.

#### E. Villgro Africa MedTech Innovation Program — open, but not a fit for NotsipBook's current product
- **Deadline:** **16 November 2026** on the VC4A-hosted programme page.
- **Geography:** Rwanda, Burundi, Ethiopia, Kenya, Tanzania and Uganda; six enterprises selected.
- **Eligibility/focus:** invention-based, technology-enabled MedTech with a differentiated medical-device/hardware product at prototype, validation, pre-commercial or early-market stage. The call explicitly excludes generic wellness apps, hospital administration tools, marketplaces and distribution-only businesses unless differentiated medical/manufacturing technology is central.
- **Support/funding:** tailored 24-month venture and technical assistance covering product/evidence, regulatory pathways, manufacturing readiness, business models and market routes. No cash award amount or application fee is published on the reviewed call page.
- **Official call/application:** https://www.vc4a.com/villgro-africa/call-for-medtech-innovation-program
- **Decision:** not suitable for NotsipBook as a software-only professional medical-community platform. Do not apply unless the product scope materially changes to include qualifying hardware innovation.

#### F. Villgro MORE HEALTH for Africa Cohort 3 — low priority
- Listed in Villgro's open-call index, but the cohort page displays no closing date.
- Advertises grants up to €80,000; published requirements include approximately US$300,000 annual revenue, demonstrated reach of 100,000 people, a dedicated team and a plan to raise US$1 million or more.
- Fit is not currently evidenced. Official requirements: https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/

#### Closed/mismatched calls — do not submit
- **WHO AFRO/TDR Impact Grants:** closed 15 September 2026.
- **GFF x CIVIC VOICES:** closed 7 October 2026; subgrants were for local CSOs/youth-led/community-based organisations in partnerships of 2–3 organisations, with at least one youth-led organisation.
- **coElevate Fund 2 Cycle 2:** closes 31 October 2026 but targets registered West African ventures in WASH and pharmaceutical R&D; Rwanda is outside the stated geography and the focus is not a fit.
- **TRIBE-HUB Grand Challenge Fund (RBC):** closed 28 February 2026. The call offered RWF 10m–50m per 6–12 month hospital-led quality-improvement/implementation-science project. PI had to be employed by a district/teaching/referral hospital, with institutional and RBC collaboration. Digital health/data-use was a priority area; this is a possible future hospital-led pilot/research route, not a direct NotsipBook startup grant. Official PDF: https://rbc.gov.rw/fileadmin/user_upload/annoucement/news/CALL_FOR_APPLICATIONS_Challenge_Fund.pdf

### 2. Cloud credits and low-cost hosting — official terms checked

| Provider | Published offer | Eligibility and cost controls |
|---|---|---|
| Cloudflare for Startups | Up to US$350,000 across tiers; Tier 3 US$10,000, Tier 2 US$100,000, Tier 1 US$350,000 | Current page requires incorporation within 10 years, funded up to Series B and within last 12 months, actively developing a technology product, live public website, public LinkedIn/X/GitHub presence, first-time application, for-profit status and business-domain email. Tier 3 says no minimum funding is required, creating an apparent conflict with the general “funded within last 12 months” criterion. Card on file required; credits expire after one year or when consumed; overages can be billed. Ask Cloudflare to clarify eligibility before applying. https://www.cloudflare.com/startups/ |
| AWS Activate | Founders starts at US$1,000; selected applicants may receive up to US$5,000; Portfolio up to US$200,000 | Pre-Series B, founded within 10 years, paid-tier AWS account and new to Activate or requesting more credits. Portfolio requires an Activate Provider Org ID. https://aws.amazon.com/it/startups/credits/ |
| Google Cloud Start | US$2,000 for 12 months | Digital-native startup with working MVP, clear business model, plans to seek venture funding soon, founded within 24 months, and no Google Cloud credits beyond free trial. Acceptance discretionary. https://cloud.google.com/startup/pre-funded |
| Microsoft for Startups | US$200 initial credits; up to US$150,000 over time | Higher milestones require business verification and sustained Azure workloads/usage: 5+ workloads for US$25k, 7+ for US$50k, 10+ workloads and about US$3,000/month usage for US$150k. This is usage-linked credit, not a cash grant. https://learn.microsoft.com/en-us/startups/microsoft-for-startups/getting-started-mfs |
| Vercel for Startups | Up to US$30,000 flexible commitment for one year | Requires approved startup-partner affiliation, Series A or earlier, application within 12 months of latest funding, company website/matching email and proof of partner. Valid payment method required; standard billing applies after credit is used or expires. https://vercel.com/startups/credits |
| Railway | Free US$1 resource allowance; Hobby US$5/month; Pro US$20/month | Subscription plus metered CPU/RAM/storage/egress. Hobby is positioned for personal projects; Pro for professional teams shipping production apps. Overage is billed. Current NotsipBook account plan is unverified. https://docs.railway.com/pricing/plans |
| DigitalOcean | Basic Droplets from US$4/month (512 MiB); 1 GiB US$6/month; 2 GiB US$12/month | Self-managed VM; backups, managed database, object storage, monitoring, security and additional bandwidth may add cost. https://www.digitalocean.com/pricing/droplets |
| Fly.io | Shared CPU compute from about US$2.19/month for 256 MiB | Region-dependent compute price; storage and egress are extra. This tiny instance is not a realistic full-stack production host. https://fly.io/pricing/ |
| Cloudflare R2 | Standard free tier: 10 GB-month storage, 1m Class A and 10m Class B operations; internet egress free | Operations/storage beyond free tier cost money. Potential future media-storage option only after read-only media audit, object-permission review, backup/restore design and migration plan. https://developers.cloudflare.com/r2/pricing/ |

**Decision:** keep the current Vercel/Railway architecture while release blockers remain. Do not migrate to AWS, Azure, Google Cloud, DigitalOcean or Fly merely to chase credits. Do not upgrade a plan or add a payment method without a separate cost review and approval. Vercel and Cloudflare startup programmes require a payment method and can create overage/expiry exposure.

### 3. Rwanda institutional and pilot discovery routes

These are potential discovery or governance routes only—not confirmed partners, pilots, endorsements, grants or integrations.

1. **National Health Intelligence Center (NHIC):** the official Ministry of Health project-intake page says all digital-health initiatives (new systems, upgrades or integrations) are reviewed for alignment, technical feasibility and national digital-health standards. A detailed proposal is required. This is a governance review route, not a grant or pilot guarantee. NotsipBook should first ask whether a professional community platform with no patient-record integration falls within the review scope. https://nhic.moh.gov.rw/project-intake/new
2. **Rwanda Health Informatics Alliance (RHIA):** professional body for clinicians, data scientists, technologists, researchers and health leaders; relevant for data-governance, interoperability, identity-verification and workforce feedback. https://rhia.rw/about-us/
3. **Rwanda Medical Association (RMA):** umbrella professional body for doctors and specialty associations; relevant for clinician workflow discovery and potential feedback sessions. https://rma.rw/contact
4. **University of Global Health Equity (UGHE) Innovation Center:** supports health innovation, practice translation and partnerships; possible academic usability/learning-workflow review. https://ughe.org/innovation-center/
5. **HealthTech Hub Africa (HTHA):** Kigali-based pan-African accelerator/network supporting government collaboration, policy, data standards and public-health-system adoption. Current site offers a “Join the Network” route, but no 2026 accelerator deadline was verified. Its 2025 accelerator required post-revenue/seed stage, at least one year in operation, two full-time team members and public-health-system intent; do not assume NotsipBook qualifies for a future cohort. https://thehealthtech.org/
6. **King Faisal Hospital Rwanda** and **Partners In Health/Inshuti Mu Buzima:** exploratory hospital/NGO discovery only. No open NotsipBook-specific pilot call or confirmed partnership was found.

**Recommended pilot design:** a small, nonbinding usability/discovery session with clinicians, students or institutional staff using synthetic/demo accounts only; no patient data, clinical-system integration, or real patient workflow until institutional permission and any required governance/ethics review are obtained.

### 4. Investor watchlist and stage fit

- **Africa Health Ventures:** pan-African seed-stage healthcare fund; official site says “scale, not pilots” and looks for high-growth healthcare businesses. No public check size or deadline is stated. NotsipBook should ask about pre-launch stage fit only after preparing a credible scalable use case and demand evidence. https://africahealthventures.com/
- **Seedstars Africa Ventures:** official initial investment range US$250,000–US$2 million; seeks talented teams, strong demand, scalable innovation and post-revenue companies with demonstrated growth. No accelerator prerequisite. NotsipBook is currently too early on verified facts. https://www.seedstars.com/funds/africa-ventures/
- **Launch Africa Ventures:** invests pre-seed through Series A across Africa, including HealthTech, but prefers at least US$25,000 net MRR, 10%+ month-over-month growth, B2B/B2B2C models and completed commercial pilots/POCs; typically avoids pre-revenue startups unless technology/IP is truly transformational. Later-stage watchlist. https://www.launchafrica.vc/faqs/

### 5. Tailored nonbinding outreach drafts — NOT SENT

**NHIC — scope clarification**
> Subject: Scope clarification — professional medical-community platform
>
> Hello NHIC team,
>
> I am seeking guidance on whether a verification-gated professional community platform for clinicians, healthcare organisations and medical students falls within the scope of NHIC's digital-health project-intake process when it is not being used as a clinical record system and is not seeking patient-record integration.
>
> We would appreciate guidance on the appropriate review pathway, documentation and any standards or approvals that should be considered before a limited usability exercise. We would use synthetic data only for any initial demonstration.
>
> This is an exploratory, nonbinding request for guidance; it is not a claim of partnership or approval.
>
> Kind regards,  
> NotsipBook founder

**RHIA — professional feedback**
> Subject: Request for digital-health workflow feedback — NotsipBook
>
> Hello RHIA team,
>
> NotsipBook is a working, not-yet-publicly-launched verification-gated community platform being developed for the medical community. We are seeking feedback on professional identity verification, responsible communication, workforce learning and data-governance boundaries.
>
> Would RHIA have an appropriate route for a short exploratory discussion or feedback session? Any demonstration would use synthetic data only, with no patient information or clinical-system access.
>
> This is a nonbinding request for feedback, not a partnership announcement.
>
> Kind regards,  
> NotsipBook founder

**UGHE Innovation Center — academic discovery**
> Subject: Exploratory academic feedback request — NotsipBook
>
> Hello Innovation Center team,
>
> I am exploring whether NotsipBook, a working but not-yet-publicly-launched verification-gated medical-community platform, could benefit from an academic usability or workflow-feedback discussion.
>
> We would value guidance on how to evaluate professional communication and learning needs among clinicians and medical students. Any initial session would use synthetic/demo data and would not involve patient records or clinical decision-making.
>
> Could you advise whether there is an appropriate inquiry or collaboration pathway?
>
> Kind regards,  
> NotsipBook founder

**HealthTech Hub Africa — network fit**
> Subject: Network-fit inquiry — Rwanda-based health-tech platform
>
> Hello HealthTech Hub Africa team,
>
> NotsipBook is a working, not-yet-publicly-launched verification-gated professional community platform for the medical community. We are reviewing the Hub's network and future programme pathways.
>
> Could you advise whether the current “Join the Network” route is appropriate for a pre-public-launch platform, and what evidence of operation, team commitment, public-sector relevance or validation is expected before applying to a future accelerator cohort?
>
> This is an exploratory, nonbinding inquiry only.
>
> Kind regards,  
> NotsipBook founder

**Africa Health Ventures — stage-fit inquiry**
> Subject: Pre-launch stage-fit question — NotsipBook, Rwanda
>
> Hello Africa Health Ventures team,
>
> I am checking whether NotsipBook could fit your seed-stage healthcare mandate at its current stage. It is a working, not-yet-publicly-launched verification-gated professional community platform for the medical community. We understand your focus is on scalable health businesses rather than pilots, and we do not want to imply revenue, adoption, partnerships or clinical outcomes that are not verified.
>
> What evidence of demand, team commitment and business-model validation would you expect before reviewing a pre-launch company?
>
> This is a nonbinding stage-fit inquiry only.
>
> Kind regards,  
> NotsipBook founder

**Seedstars — stage-fit inquiry**
> Subject: Stage-fit question — NotsipBook, Rwanda
>
> Hello Seedstars Africa Ventures team,
>
> I am checking stage fit for NotsipBook, a working but not-yet-publicly-launched verification-gated medical-community platform based in Rwanda. I see your published criteria emphasize strong product demand and post-revenue companies with demonstrated growth. We do not want to imply revenue or market validation that has not been verified.
>
> Would you recommend returning once we can substantiate demand and commercial evidence, or is there a suitable earlier-stage route?
>
> This is an exploratory, nonbinding inquiry only.
>
> Kind regards,  
> NotsipBook founder

**Launch Africa — later-stage fit**
> Subject: Future stage-fit inquiry — NotsipBook
>
> Hello Launch Africa team,
>
> NotsipBook is a working, not-yet-publicly-launched medical-community platform based in Rwanda. We note your preference for B2B/B2B2C models, completed commercial pilots and measurable recurring revenue/growth. We are not claiming to meet those thresholds today.
>
> Could you confirm whether you would recommend revisiting your investment process after commercial validation, or whether there is a suitable earlier-stage route?
>
> This is an exploratory, nonbinding inquiry only.
>
> Kind regards,  
> NotsipBook founder

No messages were sent and no investor, institution, candidate or hospital was contacted.

### 6. Agent/ambassador expression-of-interest brief

**Working title:** NotsipBook Community Feedback & Ambassador Expression of Interest.

**Purpose:** identify people who may help gather general product feedback and, only after public launch and founder approval, share accurate NotsipBook information with relevant medical/professional communities.

**Potential contributors:** clinicians, medical students, health educators, health-tech community members, NGO/community connectors and responsible content volunteers.

**Possible activities (only after scope/approval):**
- Provide structured feedback on onboarding, professional workflows and accessibility.
- Identify general community questions and non-sensitive feedback.
- Share founder-approved public information after launch.
- Suggest relevant events or organisations for future discovery.

**Boundaries:**
- This is not an employment offer, paid role, commission arrangement, equity offer or promise of future compensation.
- No candidate should be asked for patient information, passwords, ID documents, bank details or payment.
- No clinical advice on NotsipBook's behalf, no verification decisions, no access to other users' accounts, and no independent promises about jobs, partnerships, compliance, clinical outcomes or funding.
- No recruiting, external contact, public post or spending until the founder approves the role and process.

**Application questions (11):**
1. Preferred public name and safe contact method.
2. Country/city and languages.
3. Relationship to healthcare, health technology or professional communities (optional).
4. Which relevant communities can you legitimately reach, and how?
5. What would you do in the first 30 days to gather feedback or share approved information?
6. Relevant community, communication, content or event experience.
7. Weekly availability and time-zone constraints.
8. Agreement not to collect patient information or make unapproved claims.
9. Conflicts of interest or restrictions on representing other organisations.
10. Support/training needed to contribute responsibly.
11. Consent to be contacted about this expression of interest, with clear notice that it is not an employment offer.

### 7. Organic YouTube / Instagram / Facebook campaign — draft only

**Post 1 — professional community**
- Caption: “Healthcare professionals learn, communicate and collaborate across many settings. NotsipBook is preparing for its next stage: a verification-gated professional community designed for the medical community, including clinicians, healthcare organisations, NGOs and medical students. We are gathering feedback on the professional workflows that matter most. Please do not post patient-identifying information in comments.”
- 20-second script: 0–4s “Medical work is collaborative.” 4–9s show approved product screens or fictional mockups. 9–15s “Professional community. Collaboration. Learning.” 15–20s “NotsipBook is preparing for its next stage. Follow for updates.”

**Post 2 — workflow feedback**
- Caption: “The medical community is diverse: clinicians, healthcare teams, NGOs and students have different professional needs. As NotsipBook prepares for public launch, we want to learn which communication and learning workflows matter most. What professional workflow would you most want a verified community to support? Keep comments general—no patient cases or identifying details.”
- 25-second script: 0–5s “What makes a professional community useful?” 5–12s cards: “Trusted identity”, “Useful collaboration”, “Learning together”. 12–20s show a non-sensitive walkthrough or fictional UI. 20–25s “Share general workflow feedback—never patient information.”

**Post 3 — contributor interest**
- Caption: “NotsipBook is preparing an expression-of-interest process for people interested in sharing accurate information and offering product feedback. We will publish official details only after the contact route and scope are confirmed. No roles or compensation are being promised at this stage. Please do not send identity documents, passwords, bank details or patient information.”
- 20-second script: 0–5s “Interested in health-tech community building?” 5–12s “We are preparing a transparent expression-of-interest process.” 12–17s “Clear scope. Responsible communication. Privacy first.” 17–20s “Details will follow through the official NotsipBook channel.”

**Platform controls:** YouTube Shorts uses a vertical captioned edit; Instagram Reels uses the same approved edit without patient imagery or unapproved logos; Facebook uses the approved native video once an authorized Page route exists. Do not attach the canonical URL until the domain cutover and release gates are complete. After release, test one post and one short video per week for three weeks; measure qualified feedback and relevant inquiries, not vanity metrics. No paid promotion.

### 8. Connected publishing and production status — 2026-10-30

- **YouTube:** vidIQ is authenticated as the founder's account, but the connected-channel list is empty.
- **Instagram:** vidIQ connected-account list is empty.
- **Facebook:** no Facebook publishing connector is available in the current tool inventory.
- **Decision:** nothing was published or scheduled. The campaign remains draft-only.

**Production hold:** fresh anonymous session checks on the preview, temporary hostname and canonical hostname all returned HTTP 200 with `authenticated:false`, six ICE-server entries, authentication field names on five entries and `credentialType` on one. No credential values were retained. New Vercel project still reports `live:false`; latest deployment pointer is CANCELED, latest READY preview has no production target, production-target deployment remains on older commit `bf01c86`, and canonical `notsipbook.vercel.app` remains verified on the old project. GitHub combined status for main `34bc08d` reports the Railway API check as FAILURE. Railway direct service/log/volume reads still require interactive input; current backend health and media integrity remain unverified.

**Release decision: HOLD public promotion and domain cutover.** Identify and sanitize the serving backend/proxy; remove `username`, `credential`, and `credentialType` from anonymous responses; restore Railway read access; verify authenticated two-device calling and critical login/post/media/voice workflows; and inspect media storage read-only. The founder previously confirmed TURN credentials were rotated, so routine rotation is not reopened as an outstanding task. Reassess only if post-sanitization evidence confirms active credential values are still being returned.

### 9. Execution record
No applications submitted; no messages sent; no investors, partners, hospitals or candidates contacted; no agents hired; no offers/negotiations; no payments or ad spend; no content published; no production deployment, domain, credential, data or media changes.


### 10. Official opportunity and infrastructure refresh — 2026-10-31

#### Funding and accelerator calls
1. **MIT Solve — 2027 Global Health Challenge**
   - Official deadline: **6 November 2026, 12:00 noon EST / 19:00 Kigali**.
   - Prototype stage explicitly accepts an initial working version that may still be gathering feedback or testing; Solve notes prototypes often have zero users/direct beneficiaries. This is a strong stage fit for a working, not-yet-publicly-launched product.
   - Selected Solver teams receive a $10,000 grant. All selected Global Health teams receive additional Collegium prize funding that guarantees at least $25,000 in total; do not add the two figures together.
   - Nine-month programme; expected commitment around 25 hours plus in-person Solver Orientation in Cambridge and Challenge Finals in New York. No application fee is displayed on the official page.
   - **NotsipBook fit:** Conditional challenge alignment. The application must show a credible link to frontline healthcare workers, continuity of care, or equitable primary care. Describe professional communication/coordination as a theory of impact, not as a proven clinical outcome.
   - Official page/application: https://solve.mit.edu/index.php/challenges/2027-global-health-challenge

2. **100x Impact Accelerator — 2027/28**
   - Official call closes **2 November 2026**; the article does not specify a timezone.
   - Global, for-profit and nonprofit ventures may apply; health is an eligible impact area.
   - Selected ventures receive **£150,000 catalytic grant funding**, a 16-week accelerator, tailored scaling/impact support, LSE research expertise, and a longer-term partnership.
   - The official call seeks ventures with **proven models** and potential to scale impact. No application fee is displayed.
   - **NotsipBook fit:** Low at the current pre-public-launch stage unless independently verifiable adoption and impact evidence already exists. Do not invent users, partners, or outcomes to meet the evidence bar.
   - Official call: https://www.100ximpact.org/resources/100x-impact-opens-applications-for-its-next-cohort-of-ventures-ready-to-scale-proven-solutions
   - Official eligibility screen: https://100ximpact.typeform.com/2728Eligibility

3. **UNDP timbuktoo HealthTech LaunchPad**
   - Rolling applications; Cohort 2 is planned for **December 2026**, Cohort 3 for March 2027. Exact cohort dates are to be announced.
   - Eligible applicants must be based in Africa or target African healthcare markets, have a prototype/MVP, committed founding team, a clearly defined healthcare challenge, and growth potential.
   - Up to 12 months of structured incubation, mentoring, pan-African ecosystem access, pitch/investment-readiness support and demo-day opportunities. Access to future investment opportunities is not a guaranteed grant or investment.
   - No application fee is stated in the official call.
   - **NotsipBook fit:** Best accelerator route, conditional on a clear healthcare-workforce/professional coordination problem and a committed team.
   - Official call: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups
   - Application: https://airtable.com/appYbpSCCV1VosC1M/pagMQfKHj9mIYPFyN/form

4. **Villgro Africa — MORE HEALTH for Africa Cohort 3**
   - Listed under current open calls; no closing date is displayed.
   - Selected enterprises can receive grants up to **€80,000**, incubation/acceleration, investor linkages and capacity building.
   - Official eligibility requires a post-revenue social enterprise, around **$300,000 annual revenue**, demonstrated reach of **100,000 people**, a dedicated team, and a strategy to raise **$1 million+ in the next year**.
   - **NotsipBook fit:** Low unless all published thresholds can be substantiated.
   - Official call: https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
   - Application: https://app.babele.co/application-definition/1012

5. **Rwanda Hanga Venture Ignite**
   - Official Innovate Rwanda page says **applications are not open** and no cohort is currently accepting applications.
   - Applicant must be a Rwanda-registered legal entity, operating no more than five years from registration, with digital innovation and financial-management information.
   - Tier 1: ideation stage, total revenue below $10,000, no fully developed product required.
   - Tier 2: working MVP plus initial revenue, not exceeding $50,000 annual revenue.
   - Current page does not display grant amounts. Do not reuse historical media-reported caps as current terms.
   - Eligibility and status: https://innovaterwanda.rw/en/programs/4

6. **Correction to the 2026-10-30 note:** The current official Villgro funding-call index does not substantiate the previously mentioned 16 November 2026 MedTech hardware-only call. Remove that item from the active-opportunity list. The currently listed Villgro open call is MORE HEALTH for Africa Cohort 3 above.
7. Closed or mismatched calls remain excluded from the apply-now list (including WHO/TDR 2026–27 Impact Grants, which closed 15 September 2026).

#### Cloud credits — official current terms
- **AWS Activate:** Founders tier starts at $1,000; selected self-funded startups may qualify for up to $5,000 over time. Requirements include being new to Activate credits, self-funded, having a functioning company website, and being founded within the past 10 years. Portfolio tier offers up to $200,000 for provider-backed startups with an Activate Provider Org ID, pre-Series B status, website, and credit-history eligibility. Credits are not cash; no application fee is displayed. https://aws.amazon.com/aws-startups/learn/applying-for-aws-activate-credits-a-step-by-step-guide/
- **Google Cloud Start:** $2,000 in credits valid for 12 months. Requirements: digital-native technology startup, working MVP, clear business model, plans to seek venture funding soon, founded within the last 24 months, and no Google Cloud credits beyond trial. The current official Start-tier page does not list a healthcare-sector exclusion; acceptance remains at Google's discretion. https://cloud.google.com/startup/pre-funded
- **Microsoft for Startups:** $200 initial credits; additional credits unlock through verified business status and sustained Azure usage, potentially reaching $150,000 over time. Published milestones include legal-entity verification for $5,000, 5+ Azure workloads over about 60 days for $25,000, 7+ for $50,000, and 10+ workloads plus roughly $3,000/month usage for $150,000. Payment information is required for Azure setup; sponsorship converts to pay-as-you-go after credits expire or are consumed. Avoid creating spend solely to chase higher tiers. https://learn.microsoft.com/en-us/startups/microsoft-for-startups/application
- **Cloudflare for Startups:** Tier 3 advertises $10,000 credits for bootstrapped/self-funded companies under $1M raised; higher tiers are $100,000 and $350,000 for partner-funded companies. General eligibility also says incorporated within 10 years, funded within the last 12 months, active technology product, public website, public social presence, business-domain email, and for-profit status. The general recent-funding condition conflicts with Tier 3's “no minimum funding” language; clarify before applying. Credits expire after one year; a payment method is required, overages are billed, and the startup plan does not include an SLA. https://www.cloudflare.com/startups/
- **Vercel for Startups:** Up to $30,000 Flexible Commitment Amount and Enterprise-tier access; public page provides an interest form but does not publish detailed eligibility criteria. It is not cash. https://vercel.com/startups
- **Fly.io for Startups:** Up to $15,000 usage credits, one-year expiry, human review usually within a week. Eligibility is Seed or Series A and backed by a VC/accelerator; bootstrapped/self-funded companies are explicitly ineligible. No fee is displayed. https://fly.io/startups/
- **Railway:** Current pricing: Hobby $5 minimum usage for side projects; Pro $20 minimum usage with $20 monthly usage credits for production teams; Enterprise includes HIPAA BAAs and requires a $1,000 monthly commitment for that compliance tier. No current Railway startup credit offer was found; its historical $5,000 startup programme is ended. https://railway.com/pricing
- **DigitalOcean:** Basic Droplets: 512 MiB $4/month, 1 GiB $6/month, 2 GiB $12/month. Unmanaged VM; published data-centre list has no African region (Frankfurt/London/Singapore and others). Useful for low-risk testing, not a reason to migrate the current production app. https://www.digitalocean.com/pricing/droplets
- **Fly.io raw compute:** 256 MiB $2.19/month, 512 MiB $4.39, 1 GiB $8.78, 2 GiB $17.55; Africa egress is $0.12/GB and Managed Postgres starts at $38/month. Low-memory tiers are not a production recommendation for NotsipBook's full stack or media workload. https://fly.io/pricing
- **Vercel plan risk:** Both connected Vercel teams currently report Hobby. Vercel's 2026-10-19 Terms restrict Hobby to personal/non-commercial use. Pro is $20 per seat/month with a $20 usage credit. Confirm the serving team's correct plan before any commercial use; no plan was changed. https://vercel.com/legal/terms

#### Rwanda pilot and strategic-partner routes
- **NHIC / Rwanda Ministry of Health:** Formal digital-innovation proposal intake. The official process says new digital-health projects, upgrades and integrations are reviewed for alignment with national priorities, technical feasibility and digital-health standards. This is governance review, not a grant, endorsement or guaranteed pilot. https://nhic.moh.gov.rw/project-intake/new
- **Rwanda Health Informatics Alliance:** National nonprofit professional body working on health informatics, interoperability, data governance and workforce capacity. Potential standards/workflow feedback route; membership or partnership is not confirmed. https://rhia.rw/about-us/
- **Rwanda Medical Association:** Umbrella professional body for doctors and specialty societies; potential clinician discovery route. No NotsipBook pilot call found. https://rma.rw/contact
- **UGHE Innovation Center:** Supports innovation, partnerships and health-equity implementation; its East Africa Biodesign collaboration includes UGHE, University of Rwanda, Kenyatta University and Stanford. Potential academic/workflow-feedback route, not a current NotsipBook grant. https://ughe.org/innovation-center/
- **HealthTech Hub Africa:** Kigali-based pan-African accelerator and startup network. Its site invites startups to join the network for future annual cohorts/innovation challenges; no current cohort deadline is displayed. https://thehealthtech.org/
- **Partners In Health / Inshuti Mu Buzima:** Active in Rwanda and supports district-level health services, training and community programmes. Potential discovery discussion only; no public NotsipBook-specific pilot call was found. https://www.pih.org/country/rwanda
- No funded hospital/NGO pilot call specifically suitable for NotsipBook was verified this run. Any first discovery/demo should use synthetic data only, with institutional permission and no patient records.

#### Investor fit — watchlist, not outreach commitments
- **Africa Health Ventures:** Pan-African seed-stage healthcare investor; explicitly says “scale, not pilots.” No public cheque size or deadline. Better after a credible scalable use case and demand evidence. https://africahealthventures.com/
- **Seedstars Africa Ventures:** Sub-Saharan Africa, all sectors; looks for post-revenue companies with demonstrated growth and strong demand. Published initial investments $250,000–$2 million; no requirement to complete Seedstars acceleration first. Too early without revenue/growth evidence. https://www.seedstars.com/funds/africa-ventures/
- **Launch Africa Ventures:** Pre-seed through Series A across Africa; prefers at least $25,000 net MRR, 10%+ monthly growth, commercial pilots and B2B/B2B2C models; invests via equity/SAFE. Low fit before verified commercial traction. https://www.launchafrica.vc/faqs

#### Application readiness and guardrails
- Legal registration, incorporation date, revenue, previous grants/credits, investment history, team commitment, and verified user/usage evidence must be confirmed before any application; none are inferred here.
- MIT Solve is the best near-term grant-stage fit because its Prototype category explicitly allows a working solution with zero users, but the Global Health problem alignment remains conditional.
- 100x is a weak fit without proven adoption/impact. timbuktoo is the best accelerator route. Hanga is a monitor-only route until the call reopens and registration/revenue eligibility is confirmed. Villgro is a low-priority route unless all scale thresholds are evidenced.
- All seven nonbinding partner/investor drafts, the ambassador expression-of-interest brief, 11 application questions, and three organic social captions/video scripts remain drafts. No roles, employment, payment, commission, equity, partnerships or investment are promised.
- The campaign remains patient-data-free and uses only approved product screens or fictional mockups. No clinical outcomes, regulatory status, institutional adoption, compliance or traction claims may be added without evidence.

### 11. Publishing-account check — 2026-10-31
- vidIQ YouTube connected-channel list: zero channels.
- vidIQ Instagram connected-account list: zero accounts.
- Facebook publishing connector: unavailable in the current tool inventory.
- Nothing was published or scheduled. All YouTube Shorts, Instagram Reels and Facebook video/caption materials remain draft-only.


## Official deadline and eligibility confirmation — 2026-10-31 12:09 Kigali

### Time-sensitive funding routes — official pages checked
- **100x Impact 2027/28:** the official 29 September announcement says applications are worldwide and open to for-profit and nonprofit ventures in health and other impact areas, but it is looking for proven models with potential to scale. Selected ventures receive a £150,000 catalytic grant and a 16-week accelerator/longer-term partnership. The official announcement closes applications on **2 November 2026**; the Submittable page displays **12:00 PM** on 2 November but does not surface a timezone in the page text. The official materials reviewed do not state an application fee. NotsipBook is a weak current fit without verified external adoption/impact evidence; do not invent it. Official announcement: https://www.100ximpact.org/resources/100x-impact-opens-applications-for-its-next-cohort-of-ventures-ready-to-scale-proven-solutions ; application: https://100ximpactaccelerator.submittable.com/submit/b9cfdeda-39c9-4c05-8acc-db3a414d689f/100x-impact-cohort-2027-28-application
- **MIT Solve 2027 Global Health Challenge:** accepting solutions; deadline **6 November 2026, 12:00 EST = 19:00 Kigali**. Its official Prototype definition is an initial working version still receiving feedback/testing and can often have **zero users**; this is the best stage fit for a working but pre-launch NotsipBook. Challenge alignment is still conditional: the application must evidence a concrete way the product supports frontline health workers, quality primary care, or continuity of care. All selected Solver teams receive $10,000; selected 2027 Global Health teams receive additional Collegium prize funding guaranteeing at least $25,000 total. Selected teams commit about 25 hours over nine months plus two four-day flagship events (Cambridge and New York). No fee is displayed on the official challenge page. Official page: https://solve.mit.edu/index.php/challenges/2027-global-health-challenge
- **UNDP timbuktoo HealthTech LaunchPad:** rolling Pan-African applications; Cohort 2 is planned for December 2026, exact dates unannounced. Requires a prototype/MVP, committed founding team, defined healthcare/value-chain problem and growth potential. Support is incubation, mentorship, ecosystem access and investment-readiness; no direct cash grant is guaranteed. Official call: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups ; application: https://airtable.com/appYbpSCCV1VosC1M/pagMQfKHj9mIYPFyN/form
- **Hanga Venture Ignite:** the current Innovate Rwanda English programme page says no cohort is accepting applications. The programme's existence/status label is not an open call. Rwanda registration, age (maximum five years), financial records and tier-specific revenue/MVP conditions must be confirmed when a new call opens. https://innovaterwanda.rw/en/programs/4

### Cloud-credit and hosting corrections
- **Cloudflare for Startups:** current official tiers are $10k (Tier 3), $100k (Tier 2), and up to $350k (Tier 1). Tier 3 says no minimum funding and under $1m raised, but the general qualification list also says funded within the last 12 months, plus a public website, public social presence, for-profit entity and matching business-domain email. That wording is internally inconsistent for bootstrapped applicants; ask Cloudflare before relying on Tier 3 eligibility. NotsipBook's not-yet-public launch makes the website/social criteria a present blocker. https://www.cloudflare.com/startups/
- **AWS Activate:** current official page offers up to $5k for self-funded Founders applicants (starts at $1k) and up to $200k for Portfolio applicants with an Activate Provider Org ID; eligibility includes pre-Series B, incorporation within 10 years, a paid-tier AWS account, and credit-history conditions. https://aws.amazon.com/it/startups/credits/
- **Google Cloud Start:** $2k credits for 12 months; working MVP, clear business model, founded within 24 months, and no prior credits beyond trial. https://cloud.google.com/startup/pre-funded
- **Microsoft for Startups:** $200 initial Azure credits; up to $150k is unlocked over time based on verified workload adoption and sustained usage, not an unconditional grant. https://learn.microsoft.com/en-us/startups/standard-benefits/getting-started-microsoft-for-startups
- **Vercel for Startups:** up to $30k Flexible Commitment; requires approved startup-partner affiliation, Series A or earlier and application within 12 months of most recent funding, company website/domain email, partner proof, and payment method. https://vercel.com/startups/credits
- **Railway:** official pricing lists Free with $1 monthly usage allowance, Hobby $5/month with $5 included resource usage (personal projects), and Pro $20/month with $20 included resource usage for production teams; metered overages apply. https://docs.railway.com/pricing/plans
- Both connected Vercel teams were freshly confirmed on Hobby; Vercel's current Terms restrict Hobby to personal/non-commercial use. No paid upgrade was made. https://vercel.com/legal/terms

### Decision
- Priority: MIT Solve application-readiness pack first; timbuktoo rolling application second. 100x is time-critical but weak fit unless independently verified evidence of a proven model and impact exists. Hanga is monitor-only until a call opens.
- No applications were submitted. All outreach, ambassador and YouTube/Instagram/Facebook materials remain drafts; no external contact or publication occurred.


### Vercel data-use and commercial-plan risk — 2026-10-31
- Both connected Vercel teams are currently on Hobby. Official Terms (updated 19 October 2026) limit Hobby to personal/non-commercial use. They also permit Vercel to use content submitted on Hobby or trial Pro for AI/ML training and to share it with third parties for product development. Paid Pro has model training off by default; Enterprise is another route described in the Terms.
- For NotsipBook, this is a data-governance blocker in addition to the plan restriction: do not use patient data, sensitive clinician communications, identity documents, or confidential institutional material on the Hobby deployments. Use synthetic test data only until commercial-plan eligibility, model-training settings, data-processing terms and privacy/security controls are reviewed. This is not a compliance determination.
- Official terms: https://vercel.com/legal/terms
