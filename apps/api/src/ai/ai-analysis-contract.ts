import type { AiAnalysisRecord, AiFeedbackSummary } from "./ai-analysis-repository.js";
import { parseAiAnalysis, type AiAnalysisContent } from "./ai-provider.js";

export interface AiAnalysisResponse {
  status: "AVAILABLE" | "UNAVAILABLE";
  analysis: (AiAnalysisContent & { generatedAt: string }) | null;
  feedback: AiFeedbackSummary;
}

export interface AiAnalysisFeedbackInput {
  helped: boolean;
}

export const aiAnalysisFeedbackBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["helped"],
  properties: { helped: { type: "boolean" } }
} as const;

const aiContentProperties = {
  summary: { type: "string", minLength: 1, maxLength: 600 },
  category: { type: "string", minLength: 1, maxLength: 120 },
  possibleCauses: {
    type: "array",
    minItems: 1,
    maxItems: 8,
    items: { type: "string", minLength: 1, maxLength: 500 }
  },
  troubleshootingSteps: {
    type: "array",
    minItems: 1,
    maxItems: 8,
    items: { type: "string", minLength: 1, maxLength: 500 }
  },
  possibleSolutions: {
    type: "array",
    minItems: 1,
    maxItems: 8,
    items: { type: "string", minLength: 1, maxLength: 500 }
  },
  technicianAssistanceReason: { type: "string", minLength: 1, maxLength: 500 },
  generatedAt: { type: "string", format: "date-time" }
} as const;

const feedbackProperties = {
  helpfulCount: { type: "integer", minimum: 0 },
  notHelpfulCount: { type: "integer", minimum: 0 },
  userFeedback: { type: ["boolean", "null"] }
} as const;

export const aiAnalysisResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["status", "analysis", "feedback"],
  properties: {
    status: { type: "string", enum: ["AVAILABLE", "UNAVAILABLE"] },
    analysis: {
      anyOf: [
        { type: "null" },
        {
          type: "object",
          additionalProperties: false,
          required: Object.keys(aiContentProperties),
          properties: aiContentProperties
        }
      ]
    },
    feedback: {
      type: "object",
      additionalProperties: false,
      required: Object.keys(feedbackProperties),
      properties: feedbackProperties
    }
  }
} as const;

export function toAiAnalysisResponse(
  record: AiAnalysisRecord | null,
  feedback: AiFeedbackSummary
): AiAnalysisResponse {
  const content = record?.content ? parseAiAnalysis(record.content) : null;
  if (!record || !content) {
    return { status: "UNAVAILABLE", analysis: null, feedback };
  }

  return {
    status: "AVAILABLE",
    analysis: { ...content, generatedAt: record.generatedAt.toISOString() },
    feedback
  };
}
