import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const commonConditions = [
  "Apply from anywhere in the world.",
  "Skills and demonstrated ability matter more than formal degrees.",
  "Entry-level and experienced applicants are welcome where appropriate.",
  "Remote collaboration is supported.",
  "No upfront payment is required from applicants.",
  "Compensation percentages, payment conditions, and revenue-sharing agreements are disclosed and agreed in writing before work begins.",
  "No guaranteed earnings are promised under revenue-share arrangements.",
];

const jobs = [
  {
    title: "Full-Stack Developer",
    slug: "full-stack-developer",
    department: "Engineering",
    description:
      "Build, maintain, and improve the platform's frontend, backend, APIs, database, authentication, and integrations. You will work directly with the founding team on production features that serve real users across web and mobile.",
    requiredSkills: [
      "Next.js",
      "React",
      "TypeScript",
      "Node.js and API development",
      "Prisma and PostgreSQL",
      "Git, GitHub and CI/CD",
      "Payment integration and security",
      "Testing and debugging",
    ],
    optionalSkills: ["Fastify", "Redis", "Socket.IO", "Docker", "Mobile money APIs"],
    experienceLevel: "Mid-level or experienced (entry-level considered with strong portfolio)",
    payModel: "Revenue-share initially, with potential fixed compensation as revenue grows.",
    compensationDetails:
      "Revenue share is calculated only from net collected revenue after payment-provider fees, refunds, chargebacks, and documented direct costs. Attribution, payment timing, expense deductions, dispute resolution, and termination are defined in a written agreement before work begins. No guaranteed earnings.",
    revenueSharePercentage: null as number | null,
    currency: "USD",
    kpiTargets: [
      "Deliver agreed development milestones.",
      "Maintain reliable and maintainable code.",
      "Resolve critical bugs promptly.",
      "Maintain automated test coverage for core workflows.",
    ],
    applicationRequirements: [
      "Links to shipped projects or a public repository.",
      "A short note describing the hardest bug you fixed.",
      "Preferred stack and timezone availability.",
    ],
    employmentType: "CONTRACT",
    jobDuration: "Ongoing, reviewed quarterly",
    workArrangement: "Remote-first",
  },
  {
    title: "Digital Marketing & Growth Specialist",
    slug: "digital-marketing-growth-specialist",
    department: "Growth",
    description:
      "Grow the platform's global visibility, attract users, develop marketing campaigns, and increase registrations and engagement. You will own acquisition experiments from idea through measurement.",
    requiredSkills: [
      "Digital marketing and SEO",
      "Social media marketing",
      "Content strategy",
      "Paid advertising",
      "Analytics and conversion optimization",
    ],
    optionalSkills: ["Community growth", "Influencer partnerships", "Video marketing"],
    experienceLevel: "Any level with demonstrable results",
    payModel: "Commission and revenue-share.",
    compensationDetails:
      "Commission is paid on attributed, collected revenue only. Attribution windows, allowable ad spend, refund treatment, payment timing, and termination are set in writing before work begins. No guaranteed earnings.",
    revenueSharePercentage: null as number | null,
    currency: "USD",
    kpiTargets: [
      "Generate qualified user registrations.",
      "Increase monthly active users.",
      "Improve acquisition and conversion rates.",
      "Deliver measurable marketing campaigns.",
    ],
    applicationRequirements: [
      "Two examples of campaigns you ran with measurable outcomes.",
      "Your preferred channels and tools.",
      "Expected weekly availability.",
    ],
    employmentType: "CONTRACT",
    jobDuration: "Ongoing, reviewed monthly",
    workArrangement: "Remote-first",
  },
  {
    title: "Sales & Business Development Representative",
    slug: "sales-business-development-representative",
    department: "Sales",
    description:
      "Identify business opportunities, acquire customers, establish partnerships, and generate revenue. You will build a repeatable sales pipeline for a Rwanda-first platform expanding globally.",
    requiredSkills: [
      "Sales and negotiation",
      "Lead generation",
      "Communication",
      "Customer relationship management",
      "Partnership development",
    ],
    optionalSkills: ["Mobile money or fintech sales", "Kinyarwanda", "French"],
    experienceLevel: "Any level with a track record of closing",
    payModel: "Commission-based and revenue-share.",
    compensationDetails:
      "Commission is paid only after customer payments are collected and cleared. Deal attribution, refunds, chargebacks, payment timing, and termination are defined in writing. No guaranteed earnings.",
    revenueSharePercentage: null as number | null,
    currency: "USD",
    kpiTargets: [
      "Generate qualified leads.",
      "Convert prospects into paying customers.",
      "Establish strategic partnerships.",
      "Meet agreed monthly revenue targets.",
    ],
    applicationRequirements: [
      "A short description of a deal or partnership you closed.",
      "Your network in Rwanda or your target market.",
      "Preferred communication channels.",
    ],
    employmentType: "CONTRACT",
    jobDuration: "Ongoing, reviewed monthly",
    workArrangement: "Remote-first",
  },
  {
    title: "Content Creator & Social Media Manager",
    slug: "content-creator-social-media-manager",
    department: "Marketing",
    description:
      "Create engaging content, promote the platform, manage social media communities, and increase brand awareness. You will turn product updates into stories people want to share.",
    requiredSkills: [
      "Video production and editing",
      "Graphic design",
      "Copywriting",
      "Social media management",
      "Storytelling and creativity",
    ],
    optionalSkills: ["Motion graphics", "Photography", "Community moderation"],
    experienceLevel: "Any level with a strong portfolio",
    payModel: "Per-project payment, commission, or revenue-share.",
    compensationDetails:
      "Per-project fees are agreed per deliverable. Commission or revenue share applies only to collected revenue attributable to your work. Usage rights, revision limits, payment timing, and termination are agreed in writing. No guaranteed earnings.",
    revenueSharePercentage: null as number | null,
    currency: "USD",
    kpiTargets: [
      "Publish agreed content volumes.",
      "Grow audience reach and engagement.",
      "Generate traffic and registrations.",
      "Maintain brand consistency.",
    ],
    applicationRequirements: [
      "Portfolio of videos, designs, or posts you created.",
      "Links to accounts you managed.",
      "Your editing tools and turnaround time.",
    ],
    employmentType: "CONTRACT",
    jobDuration: "Project-based or ongoing",
    workArrangement: "Remote-first",
  },
  {
    title: "Customer Support & Community Manager",
    slug: "customer-support-community-manager",
    department: "Operations",
    description:
      "Support users, respond to questions, resolve issues, manage communities, and improve customer satisfaction. You are the voice of the platform when something goes wrong.",
    requiredSkills: [
      "Communication",
      "Problem-solving",
      "Customer service",
      "Community management",
      "Written and verbal English",
    ],
    optionalSkills: ["Kinyarwanda", "French", "Swahili", "Technical troubleshooting"],
    experienceLevel: "Entry-level or experienced",
    payModel: "Revenue-share initially, or fixed compensation when financially sustainable.",
    compensationDetails:
      "Revenue share is calculated from net collected revenue only. Support coverage expectations, escalation paths, payment timing, and termination are defined in writing. Fixed compensation may replace revenue share when recurring revenue supports it. No guaranteed earnings.",
    revenueSharePercentage: null as number | null,
    currency: "USD",
    kpiTargets: [
      "Respond within agreed service-level times.",
      "Resolve customer issues effectively.",
      "Maintain customer satisfaction.",
      "Reduce unresolved support requests.",
    ],
    applicationRequirements: [
      "A sample reply to an angry customer.",
      "Languages you can support and your availability.",
      "Experience with any support tool.",
    ],
    employmentType: "CONTRACT",
    jobDuration: "Ongoing, reviewed monthly",
    workArrangement: "Remote-first",
  },
  {
    title: "Strategic Partnerships & Affiliate Manager",
    slug: "strategic-partnerships-affiliate-manager",
    department: "Business Development",
    description:
      "Build relationships with organizations, influencers, affiliates, agents, and businesses worldwide to expand the platform. You will design partner programs that produce measurable referrals.",
    requiredSkills: [
      "Networking",
      "Negotiation",
      "Partnership management",
      "Affiliate marketing",
      "Business development",
    ],
    optionalSkills: ["Fintech partnerships", "Agent networks", "Community organizations"],
    experienceLevel: "Mid-level or experienced",
    payModel: "Commission and revenue-share.",
    compensationDetails:
      "Partner commissions are paid only on collected revenue attributed through agreed tracking. Attribution rules, payout timing, refunds, chargebacks, and termination are defined in writing. No guaranteed earnings.",
    revenueSharePercentage: null as number | null,
    currency: "USD",
    kpiTargets: [
      "Acquire qualified partners.",
      "Activate productive partnerships.",
      "Generate measurable referral traffic and revenue.",
      "Maintain partner relationships.",
    ],
    applicationRequirements: [
      "Examples of partners or affiliates you recruited.",
      "How you track referral performance.",
      "Your target partner categories.",
    ],
    employmentType: "CONTRACT",
    jobDuration: "Ongoing, reviewed quarterly",
    workArrangement: "Remote-first",
  },
];

async function main() {
  for (const job of jobs) {
    await prisma.jobPosting.upsert({
      where: { slug: job.slug },
      update: {
        title: job.title,
        description: job.description,
        department: job.department,
        requiredSkills: job.requiredSkills,
        optionalSkills: job.optionalSkills,
        experienceLevel: job.experienceLevel,
        workArrangement: job.workArrangement,
        eligibleCountries: [],
        payModel: job.payModel,
        compensationDetails: job.compensationDetails,
        revenueSharePercentage: job.revenueSharePercentage,
        currency: job.currency,
        kpiTargets: job.kpiTargets,
        employmentType: job.employmentType,
        jobDuration: job.jobDuration,
        applicationRequirements: [...job.applicationRequirements, ...commonConditions],
        status: "published",
      },
      create: {
        title: job.title,
        slug: job.slug,
        description: job.description,
        department: job.department,
        requiredSkills: job.requiredSkills,
        optionalSkills: job.optionalSkills,
        experienceLevel: job.experienceLevel,
        workArrangement: job.workArrangement,
        eligibleCountries: [],
        payModel: job.payModel,
        compensationDetails: job.compensationDetails,
        revenueSharePercentage: job.revenueSharePercentage,
        currency: job.currency,
        kpiTargets: job.kpiTargets,
        employmentType: job.employmentType,
        jobDuration: job.jobDuration,
        applicationRequirements: [...job.applicationRequirements, ...commonConditions],
        status: "published",
      },
    });

    console.log(`Published ${job.title} (/careers/${job.slug})`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
