export type LeadScoreFactor = {
  score: number;
  explanation: string;
  evidence: string[];
};

export type LeadScoreResult = {
  score: number;
  priority: "High" | "Medium" | "Low" | "Needs review";
  factors: Record<
    "businessFit" |
    "digitalPresenceOpportunity" |
    "serviceRelevance" |
    "informationCompleteness" |
    "growthSignals" |
    "contactability",
    LeadScoreFactor
  >;
};

export function calculateLeadScore(input: {
  websitePresent: boolean;
  websiteHasUsabilitySignal: boolean;
  serviceMatches: number;
  populatedFieldCount: number;
  growthSignalCount: number;
  contactChannelCount: number;
  businessUnitEvidenceCount: number;
}): LeadScoreResult {
  const businessFit = input.businessUnitEvidenceCount >= 2
    ? 25
    : input.businessUnitEvidenceCount === 1
      ? 15
      : 5;
  const digitalPresence = input.websitePresent
    ? (input.websiteHasUsabilitySignal ? 16 : 12)
    : 5;
  const serviceRelevance = Math.min(20, input.serviceMatches * 7);
  const informationCompleteness = Math.min(15, Math.round(input.populatedFieldCount * 1.5));
  const growthSignals = Math.min(10, input.growthSignalCount * 3);
  const contactability = Math.min(10, input.contactChannelCount * 5);

  const score = Math.min(
    100,
    businessFit +
      digitalPresence +
      serviceRelevance +
      informationCompleteness +
      growthSignals +
      contactability,
  );

  const priority =
    score >= 80 ? "High" :
    score >= 60 ? "Medium" :
    score >= 40 ? "Low" :
    "Needs review";

  return {
    score,
    priority,
    factors: {
      businessFit: {
        score: businessFit,
        explanation: "Evidence supporting a match with an actual EMRALD CAS service.",
        evidence: [`${input.businessUnitEvidenceCount} business-unit evidence signal(s)`],
      },
      digitalPresenceOpportunity: {
        score: digitalPresence,
        explanation: "Website and digital presence opportunity, not proof of a defect.",
        evidence: [input.websitePresent ? "Website exists" : "Website is missing"],
      },
      serviceRelevance: {
        score: serviceRelevance,
        explanation: "Number of actual services supported by evidence.",
        evidence: [`${input.serviceMatches} service match(es)`],
      },
      informationCompleteness: {
        score: informationCompleteness,
        explanation: "Completeness of verified CRM fields.",
        evidence: [`${input.populatedFieldCount} populated CRM fields`],
      },
      growthSignals: {
        score: growthSignals,
        explanation: "Observable public growth or expansion evidence.",
        evidence: [`${input.growthSignalCount} growth signal(s)`],
      },
      contactability: {
        score: contactability,
        explanation: "Public contact channels available.",
        evidence: [`${input.contactChannelCount} contact channel(s)`],
      },
    },
  };
}
