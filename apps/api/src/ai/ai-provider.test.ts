import { describe, expect, it, vi } from "vitest";

import { createAiAnalysisProvider, parseAiAnalysis } from "./ai-provider.js";

const validAnalysis = {
  summary: "The laptop flashes its power light once and does not start.",
  category: "Likely power or startup issue",
  possibleCauses: ["Battery or charger problem", "A recent update affected startup"],
  troubleshootingSteps: ["Disconnect accessories", "Try the charger and power button again"],
  possibleSolutions: ["Use a known-good charger", "Have a technician inspect the power path"],
  technicianAssistanceReason: "Escalate if the laptop remains unresponsive or shows heat or smoke."
};

describe("parseAiAnalysis", () => {
  it("accepts the complete bounded analysis shape", () => {
    expect(parseAiAnalysis(validAnalysis)).toEqual(validAnalysis);
  });

  it.each([
    {},
    { ...validAnalysis, troubleshootingSteps: [] },
    { ...validAnalysis, possibleCauses: ["x".repeat(501)] },
    { ...validAnalysis, possibleSolutions: Array.from({ length: 9 }, () => "x") },
    { ...validAnalysis, technicianAssistanceReason: null }
  ])("rejects incomplete or oversized output", (value) => {
    expect(parseAiAnalysis(value)).toBeNull();
  });
});

describe("createAiAnalysisProvider", () => {
  it("returns no provider when credentials are absent", () => {
    expect(createAiAnalysisProvider({})).toBeNull();
  });

  it("turns a valid provider response into analysis", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify(validAnalysis) } }] }),
          {
            status: 200,
            headers: { "content-type": "application/json" }
          }
        )
      )
    );
    const provider = createAiAnalysisProvider({ AI_API_KEY: "test-key" });
    const result = await provider?.generate({
      title: "Laptop",
      description: "It will not start.",
      setup: "Laptop",
      additionalInformation: null
    });
    expect(result).toEqual(validAnalysis);
    vi.unstubAllGlobals();
  });

  it("returns unavailable for provider failures and timeouts", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    const provider = createAiAnalysisProvider({ AI_API_KEY: "test-key" });
    await expect(
      provider?.generate({
        title: "Laptop",
        description: "It will not start.",
        setup: "Laptop",
        additionalInformation: null
      })
    ).resolves.toBeNull();
    vi.unstubAllGlobals();
  });
});
