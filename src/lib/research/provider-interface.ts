import type { z } from "zod";
import type { aiResearchReportSchema } from "./schemas";

export type AIResearchInput = {
  prospect: Record<string, unknown>;
  websiteText: string | null;
  sourceReferences: Array<{
    type: "prospect" | "discovery" | "website";
    url: string | null;
    reference: string;
  }>;
};

export interface AIResearchProvider {
  readonly name: string;
  readonly model: string;
  research(
    input: AIResearchInput,
  ): Promise<z.infer<typeof aiResearchReportSchema>>;
}
