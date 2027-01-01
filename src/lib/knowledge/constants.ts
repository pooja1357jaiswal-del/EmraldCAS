export const KNOWLEDGE_CATEGORIES = [
  "Sales frameworks",
  "Sales psychology",
  "Lead generation strategies",
  "Outreach scripts",
  "WhatsApp message templates",
  "Email templates",
  "Discovery questions",
  "Objection-handling frameworks",
  "Negotiation strategies",
  "Closing techniques",
  "Follow-up strategies",
  "Industry-specific sales knowledge",
  "Product and service knowledge",
  "Case studies",
  "Internal sales playbooks",
] as const;

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number];

export const FOUR_CS_STAGES = [
  {
    value: "connection",
    label: "1. Connection",
    description:
      "Prospect opening, WhatsApp/Email/LinkedIn outreach, introduction, and conversation starters.",
  },
  {
    value: "consumption",
    label: "2. Consumption",
    description:
      "Educational content, trust-building material, case studies, value demonstrations, and follow-up content.",
  },
  {
    value: "conversation",
    label: "3. Conversation",
    description:
      "Meeting opening, discovery questions, pain identification, qualification, ROI discussion, demo, and objections.",
  },
  {
    value: "conversion",
    label: "4. Conversion",
    description:
      "Offer presentation, pricing explanation, negotiation, closing, payment discussion, and onboarding transition.",
  },
] as const;

export type FourCsStage = (typeof FOUR_CS_STAGES)[number]["value"];

export const OBJECTION_CATEGORIES = [
  { value: "too_expensive", label: "Too expensive" },
  { value: "need_to_think", label: "Need to think about it" },
  { value: "not_interested", label: "Not interested" },
  { value: "already_have_provider", label: "Already have a provider" },
  { value: "dont_trust_ai", label: "Don't trust AI" },
  { value: "consult_partner", label: "Need to consult a partner" },
  { value: "not_right_time", label: "Not the right time" },
  { value: "send_whatsapp_details", label: "Send details on WhatsApp" },
  { value: "what_is_roi", label: "What is the ROI?" },
  { value: "how_implementation_works", label: "How does implementation work?" },
  { value: "system_failure_risk", label: "What happens if the system fails?" },
  { value: "general", label: "General / Other" },
] as const;

export type ObjectionCategory = (typeof OBJECTION_CATEGORIES)[number]["value"];

export const TEMPLATE_CHANNELS = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "call", label: "Call script" },
  { value: "meeting", label: "Meeting agenda" },
  { value: "sms", label: "SMS" },
] as const;

export const PHASE_3_EXTERNAL_REFERENCES = [
  {
    title: "Alex Hormozi — Value Equation & Offer Creation",
    url: "https://www.youtube.com/@AlexHormozi",
    authorAttribution: "Alex Hormozi",
    licenseOrAccessNote:
      "External YouTube channel reference only. Full transcripts are not automatically scraped; add licensed notes or user-provided transcripts manually.",
    tags: ["offers", "value-equation", "closing", "objections"],
  },
  {
    title: "Student of Sales — B2B Discovery & Consultative Selling",
    url: "https://www.youtube.com/@studentofsales",
    authorAttribution: "Student of Sales",
    licenseOrAccessNote:
      "External YouTube channel reference only. Store original team takeaways or user-provided notes separately from source material.",
    tags: ["discovery", "consultative-selling", "closing"],
  },
  {
    title: "Viplav AI Marketing — AI Agency Positioning & Outreach",
    url: "https://www.youtube.com/@ViplavAiMarketing",
    authorAttribution: "Viplav AI Marketing",
    licenseOrAccessNote:
      "External YouTube channel reference only. Reference metadata stored without bypassing YouTube access controls.",
    tags: ["ai-automation", "outreach", "agency-sales"],
  },
  {
    title: "Ankit Ravindra Jain — High-Ticket Sales & Mindset",
    url: "https://www.youtube.com/@ankitravindrajain",
    authorAttribution: "Ankit Ravindra Jain",
    licenseOrAccessNote:
      "External YouTube channel reference only. Add authorized summaries in internal notes.",
    tags: ["high-ticket", "sales-psychology", "negotiation"],
  },
  {
    title: "Rajiv Talreja — SME Business Coaching & Sales Systems",
    url: "https://www.youtube.com/@Rajiv.Talreja",
    authorAttribution: "Rajiv Talreja",
    licenseOrAccessNote:
      "External YouTube channel reference only. Metadata link preserved with author attribution.",
    tags: ["sme-sales", "playbooks", "conversion"],
  },
  {
    title: "Coach Animesh — Sales Execution & Objection Handling",
    url: "https://www.youtube.com/@coachanimesh-AK",
    authorAttribution: "Coach Animesh",
    licenseOrAccessNote:
      "External YouTube channel reference only. Metadata link preserved with author attribution.",
    tags: ["objections", "closing", "follow-up"],
  },
  {
    title: "Dr. Ritesh Malik — Founder Selling & B2B Growth",
    url: "https://www.youtube.com/@drriteshmalik",
    authorAttribution: "Dr. Ritesh Malik",
    licenseOrAccessNote:
      "External YouTube channel reference only. Metadata link preserved with author attribution.",
    tags: ["founder-sales", "b2b", "trust"],
  },
  {
    title: "Sales Training Video Reference #1 (BZv_N4I_THQ)",
    url: "https://youtu.be/BZv_N4I_THQ",
    authorAttribution: "External Video Reference",
    licenseOrAccessNote:
      "External YouTube video link stored as reference metadata. No automatic transcript scraping.",
    tags: ["video-reference", "sales-training"],
  },
  {
    title: "Sales Training Video Reference #2 (M2OYgUoQwyk)",
    url: "https://youtu.be/M2OYgUoQwyk",
    authorAttribution: "External Video Reference",
    licenseOrAccessNote:
      "External YouTube video link stored as reference metadata. No automatic transcript scraping.",
    tags: ["video-reference", "sales-training"],
  },
  {
    title: "Sales Training Video Reference #3 (s0_ppF6qUGU)",
    url: "https://youtu.be/s0_ppF6qUGU",
    authorAttribution: "External Video Reference",
    licenseOrAccessNote:
      "External YouTube video link stored as reference metadata. No automatic transcript scraping.",
    tags: ["video-reference", "sales-training"],
  },
  {
    title: "Sales Training Video Reference #4 (OXlbIS1h9vM)",
    url: "https://youtu.be/OXlbIS1h9vM",
    authorAttribution: "External Video Reference",
    licenseOrAccessNote:
      "External YouTube video link stored as reference metadata. No automatic transcript scraping.",
    tags: ["video-reference", "sales-training"],
  },
  {
    title: "Sales Training Video Reference #5 (nsFKkeQg-V0)",
    url: "https://youtu.be/nsFKkeQg-V0",
    authorAttribution: "External Video Reference",
    licenseOrAccessNote:
      "External YouTube video link stored as reference metadata. No automatic transcript scraping.",
    tags: ["video-reference", "sales-training"],
  },
  {
    title: "Sales Training Video Reference #6 (M4EJfL83BVw)",
    url: "https://youtu.be/M4EJfL83BVw",
    authorAttribution: "External Video Reference",
    licenseOrAccessNote:
      "External YouTube video link stored as reference metadata. No automatic transcript scraping.",
    tags: ["video-reference", "sales-training"],
  },
  {
    title: "Sales Training Video Reference #7 (bx48qPlaGvE)",
    url: "https://youtu.be/bx48qPlaGvE",
    authorAttribution: "External Video Reference",
    licenseOrAccessNote:
      "External YouTube video link stored as reference metadata. No automatic transcript scraping.",
    tags: ["video-reference", "sales-training"],
  },
] as const;

export const BUSINESS_UNIT_KNOWLEDGE_DOMAINS: Record<
  string,
  { label: string; topics: string[] }
> = {
  "emerald-technologies": {
    label: "EMERALD TECHNOLOGIES",
    topics: [
      "Website development sales",
      "Custom software sales",
      "App development",
      "Digital marketing",
      "Lead generation",
      "AI automation",
      "CRM implementation",
      "WhatsApp automation",
      "SaaS and business systems",
    ],
  },
  solarconnect: {
    label: "SOLARCONNECT",
    topics: [
      "Solar company qualification",
      "Solar business sales challenges",
      "AI outbound calling",
      "Lead qualification",
      "Appointment generation",
      "Voice agent demonstrations",
      "ROI conversations",
      "Pricing objections",
      "Integration objections",
      "Closing solar business owners",
    ],
  },
  autoclinic: {
    label: "AUTOCLINIC",
    topics: [
      "Dental clinic sales",
      "Healthcare clinic enquiries",
      "AI receptionist",
      "Appointment automation",
      "Missed enquiry management",
      "Clinic CRM",
      "Patient enquiry workflows",
      "Clinic owner objections",
      "Pricing and ROI conversations",
    ],
  },
};

export function resolveBusinessUnitFocusTopics(unitNameOrSlug: string): string[] {
  const normalized = unitNameOrSlug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (normalized.includes("solar")) {
    return BUSINESS_UNIT_KNOWLEDGE_DOMAINS.solarconnect.topics;
  }
  if (normalized.includes("auto") || normalized.includes("clinic")) {
    return BUSINESS_UNIT_KNOWLEDGE_DOMAINS.autoclinic.topics;
  }
  return BUSINESS_UNIT_KNOWLEDGE_DOMAINS["emerald-technologies"].topics;
}

export const STARTER_4CS_PLAYBOOKS = [
  {
    fourCsStage: "connection" as const,
    title: "4Cs — Connection: First-Touch Multi-Channel Opening",
    objective:
      "Earn a relevant, low-friction reply from a verified prospect without premature pitching.",
    targetAudience: "Founders, clinic directors, and solar EPC owners",
    whenToUse:
      "Initial outreach via WhatsApp, email, or LinkedIn after prospect research is complete.",
    steps: [
      "Reference one verified observation from the prospect's public website or listing.",
      "Name the specific bottleneck common in their business unit (missed enquiries, slow follow-up, or manual lead tracking).",
      "Ask a short permission-based question instead of sending a long brochure.",
    ],
    exampleScripts: [
      "Hi {{contact_name}}, noticed {{business_name}} handles inbound enquiries through {{channel}}. Quick question — how are after-hours or missed enquiries currently followed up?",
    ],
    commonMistakes: [
      "Sending a 5-paragraph pitch on message one.",
      "Claiming guaranteed results without knowing current lead volume.",
    ],
    successCriteria: [
      "Prospect replies with context on their current workflow or agrees to a 10-minute discovery call.",
    ],
    sourceReferences: ["EMERALD CAS 4Cs Sales Framework (Draft starter template — customize & approve)"],
  },
  {
    fourCsStage: "consumption" as const,
    title: "4Cs — Consumption: Value Proof & Pre-Call Trust Building",
    objective:
      "Help the prospect understand the workflow gap and solution credibility before the live sales conversation.",
    targetAudience: "Warm replies and prospects requesting details on WhatsApp or email",
    whenToUse:
      "Between initial reply and scheduled discovery/demo meeting.",
    steps: [
      "Share one concise workflow breakdown or short relevant case study.",
      "Highlight measurable operational improvements without fabricating guarantees.",
      "Confirm the meeting agenda and decision-makers attending.",
    ],
    exampleScripts: [
      "Sharing a 2-minute overview of how our team structures {{service_name}} for {{industry}} teams — let me know which part is most relevant ahead of our call on {{meeting_date}}.",
    ],
    commonMistakes: [
      "Dumping generic PDFs without explaining why it matters to their specific business.",
    ],
    successCriteria: [
      "Prospect reviews the brief and enters the meeting informed on scope.",
    ],
    sourceReferences: ["EMERALD CAS 4Cs Sales Framework (Draft starter template — customize & approve)"],
  },
  {
    fourCsStage: "conversation" as const,
    title: "4Cs — Conversation: Structured Discovery & Qualification",
    objective:
      "Diagnose lead flow, missed revenue leakage, decision criteria, and ROI drivers before presenting pricing.",
    targetAudience: "Qualified prospects in discovery or live demonstration meetings",
    whenToUse:
      "During discovery calls, voice-agent demos, or clinic/agency scoping meetings.",
    steps: [
      "Confirm current monthly enquiry volume, response time, and conversion bottlenecks.",
      "Quantify cost of missed or unfollowed leads using the prospect's own numbers.",
      "Present a tailored walkthrough tied directly to the 2-3 pains they confirmed.",
      "Surface objections early with calm, curious follow-up questions.",
    ],
    exampleScripts: [
      "Before I walk through the system, how many inbound enquiries does {{business_name}} receive each week, and what happens when nobody can answer within 5 minutes?",
    ],
    commonMistakes: [
      "Demoing every feature before uncovering the prospect's primary bottleneck.",
      "Arguing with an objection instead of isolating the underlying concern.",
    ],
    successCriteria: [
      "Clear mutual agreement on problem cost, scope fit, timeline, and stakeholders.",
    ],
    sourceReferences: ["EMERALD CAS 4Cs Sales Framework (Draft starter template — customize & approve)"],
  },
  {
    fourCsStage: "conversion" as const,
    title: "4Cs — Conversion: Transparent Offer, Pricing & Onboarding",
    objective:
      "Present a clear commercial offer, resolve final hesitations ethically, and transition cleanly to onboarding.",
    targetAudience: "Decision-makers ready for proposal or commercial review",
    whenToUse:
      "After discovery confirms fit and measurable operational value.",
    steps: [
      "Recap confirmed goals and metrics in the prospect's own words.",
      "Present scope, deliverables, implementation timeline, and pricing clearly.",
      "Address partner/budget/timing concerns without artificial scarcity or pressure.",
      "Confirm next step: signed scope, payment schedule, and kickoff call.",
    ],
    exampleScripts: [
      "Based on the {{pain_point}} you shared, the rollout covers {{deliverables}} over {{timeline}}. Does this scope cover everything you need to go live smoothly?",
    ],
    commonMistakes: [
      "Using fake countdown urgency or misleading guarantees.",
      "Dropping price immediately without understanding what feels unclear.",
    ],
    successCriteria: [
      "Written approval, clear payment milestone, and scheduled onboarding kickoff.",
    ],
    sourceReferences: ["EMERALD CAS 4Cs Sales Framework (Draft starter template — customize & approve)"],
  },
];

export const INITIAL_OBJECTION_TEMPLATES: Array<{
  category: ObjectionCategory;
  objection: string;
  underlyingConcern: string;
  recommendedResponse: string;
  followUpQuestion: string;
  supportingFramework: string;
}> = [
  {
    category: "too_expensive",
    objection: "It's too expensive.",
    underlyingConcern:
      "ROI or monthly payback is not yet clear relative to their current enquiry leakage.",
    recommendedResponse:
      "Completely fair to look closely at cost. Usually teams look at this alongside the enquiries currently slipping through unanswered.",
    followUpQuestion:
      "If we look at your average deal or patient value, how many recovered bookings per month would make this comfortably pay for itself?",
    supportingFramework: "Value-to-cost framing (4Cs Conversation)",
  },
  {
    category: "need_to_think",
    objection: "I need to think about it.",
    underlyingConcern:
      "An unspoken question around implementation effort, risk, or internal alignment remains unresolved.",
    recommendedResponse:
      "Of course — it makes sense to evaluate carefully. Usually when someone wants to think it over, there is one specific piece that still feels uncertain.",
    followUpQuestion:
      "To make your review easier, is the main question around the scope, the timeline, or the budget?",
    supportingFramework: "Clarify & isolate concern",
  },
  {
    category: "not_interested",
    objection: "Not interested right now.",
    underlyingConcern:
      "Outreach felt generic or they assume it is another cold pitch with no relevance to their current priorities.",
    recommendedResponse:
      "Understood, appreciate you telling me directly. I reached out only because of how enquiries are handled when your team is busy.",
    followUpQuestion:
      "Just so I don't follow up unnecessarily — is inbound lead follow-up already automated for you, or simply not a priority this quarter?",
    supportingFramework: "Low-friction disqualification",
  },
  {
    category: "already_have_provider",
    objection: "We already have a provider / agency / CRM.",
    underlyingConcern:
      "Switching cost and fear of disrupting existing workflows.",
    recommendedResponse:
      "Great that you already have a setup in place — we never recommend ripping out what works.",
    followUpQuestion:
      "Out of curiosity, how happy are you with their speed-to-lead and reporting right now, or is there any gap you wish they handled better?",
    supportingFramework: "Gap discovery without bashing incumbent",
  },
  {
    category: "dont_trust_ai",
    objection: "We don't trust AI with our customers or leads.",
    underlyingConcern:
      "Fear of robotic replies, hallucinations, or damaging brand reputation.",
    recommendedResponse:
      "That's a very valid concern. We design workflows with strict approved scripts, human handoff triggers, and zero unverified claims so your team stays in control.",
    followUpQuestion:
      "Would it help to review a controlled test script with clear human-escalation boundaries before anything ever faces a customer?",
    supportingFramework: "Guardrails & human-in-the-loop reassurance",
  },
  {
    category: "consult_partner",
    objection: "I need to consult my partner / co-founder.",
    underlyingConcern:
      "Joint decision-making authority and needing concise material to explain internally.",
    recommendedResponse:
      "Makes total sense for a joint decision. Happy to put together a one-page summary of the scope, timeline, and numbers so you both have clear facts.",
    followUpQuestion:
      "What is the top question your partner will likely ask so I can address it clearly in that summary — or would a 15-minute joint call work better?",
    supportingFramework: "Champion enablement",
  },
  {
    category: "not_right_time",
    objection: "It's not the right time.",
    underlyingConcern:
      "Bandwidth constraints, seasonal workload, or competing operational priorities.",
    recommendedResponse:
      "Appreciate the transparency on timing. Launching during a chaotic week doesn't help anyone.",
    followUpQuestion:
      "When does your calendar open up to revisit this, and what would need to be true then for it to be worthwhile?",
    supportingFramework: "Respectful timing lock",
  },
  {
    category: "send_whatsapp_details",
    objection: "Just send details on WhatsApp.",
    underlyingConcern:
      "Wants to screen relevance asynchronously before committing meeting time.",
    recommendedResponse:
      "Sure, I can send a concise 3-bullet breakdown on WhatsApp right away so it's easy to scan.",
    followUpQuestion:
      "So I send only what's relevant — are you mainly looking at lead generation, response automation, or CRM tracking?",
    supportingFramework: "Micro-qualification before sending",
  },
  {
    category: "what_is_roi",
    objection: "What is the ROI?",
    underlyingConcern:
      "Needs concrete, believable unit economics instead of vague hype.",
    recommendedResponse:
      "ROI depends directly on your current enquiry volume, average deal value, and response speed — we never invent generic ROI numbers.",
    followUpQuestion:
      "If you share roughly how many leads come in monthly and your average customer value, we can calculate a conservative breakeven together right now.",
    supportingFramework: "Collaborative unit-economics math",
  },
  {
    category: "how_implementation_works",
    objection: "How does implementation work?",
    underlyingConcern:
      "Worried implementation will consume heavy team time or disrupt daily operations.",
    recommendedResponse:
      "We break rollout into clear phases: discovery & script approval, sandbox setup, team review, and controlled go-live with minimal disruption to your daily work.",
    followUpQuestion:
      "Which systems do you currently use for leads or appointments so I can outline the exact integration steps?",
    supportingFramework: "Phased onboarding clarity",
  },
  {
    category: "system_failure_risk",
    objection: "What happens if the system fails or gives a wrong response?",
    underlyingConcern:
      "Operational continuity, fallback routing, and accountability.",
    recommendedResponse:
      "Every automation includes fallback routing to your team, strict response boundaries, logging, and manual override controls so no lead is stranded.",
    followUpQuestion:
      "Who on your team would act as the fallback point of contact if a customer requests a human right away?",
    supportingFramework: "Reliability & fallback transparency",
  },
];

export const ASSISTANT_QUICK_QUESTIONS = [
  "How should I approach this prospect?",
  "What should I say in my first WhatsApp message?",
  "How should I handle this objection?",
  "What questions should I ask during the meeting?",
  "How do I explain the value of this service?",
  "How should I present the pricing?",
  "How do I close this deal?",
  "What should my next follow-up be?",
] as const;

export const ALLOWED_UPLOAD_EXTENSIONS = [
  ".pdf",
  ".docx",
  ".txt",
  ".md",
  ".csv",
] as const;

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/x-markdown",
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
]);

export const DEFAULT_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
