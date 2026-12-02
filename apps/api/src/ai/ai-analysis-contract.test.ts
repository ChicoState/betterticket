import { describe, expect, it } from "vitest";

import { toAiAnalysisResponse } from "./ai-analysis-contract.js";

const feedback = { helpfulCount: 0, notHelpfulCount: 0, userFeedback: null };
const content = {
  summary: "The laptop does not start.",
  category: "Startup issue",
  possibleCauses: ["Power delivery problem"],
  troubleshootingSteps: ["Try a known-good charger"],
  possibleSolutions: ["Ask IT to inspect the power path"],
  technicianAssistanceReason: "Escalate if it stays unresponsive."
};

describe("toAiAnalysisResponse", () => {
  it("returns unavailable when persisted content is not bounded and complete", () => {
    const response = toAiAnalysisResponse(
      {
        ticketId: "ticket-id",
        status: "AVAILABLE",
        content: { ...content, possibleCauses: ["x".repeat(501)] },
        generatedAt: new Date("2026-11-18T18:00:00.000Z")
      },
      feedback
    );

    expect(response).toEqual({ status: "UNAVAILABLE", analysis: null, feedback });
  });

  it("returns validated content and an ISO generation timestamp", () => {
    const response = toAiAnalysisResponse(
      {
        ticketId: "ticket-id",
        status: "AVAILABLE",
        content,
        generatedAt: new Date("2026-11-18T18:00:00.000Z")
      },
      feedback
    );

    expect(response).toMatchObject({
      status: "AVAILABLE",
      analysis: { ...content, generatedAt: "2026-11-18T18:00:00.000Z" }
    });
  });
});
