import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AiTicketAnalysis } from "./AiTicketAnalysis.js";

const analysis = {
  status: "AVAILABLE",
  analysis: {
    summary: "The laptop reports a power symptom and does not start.",
    category: "Likely startup issue",
    possibleCauses: ["Power delivery problem"],
    troubleshootingSteps: ["Try a known-good charger"],
    possibleSolutions: ["Ask IT to inspect the power path"],
    technicianAssistanceReason: "Escalate if it stays unresponsive.",
    generatedAt: "2026-11-18T18:00:00.000Z"
  },
  feedback: { helpfulCount: 1, notHelpfulCount: 0, userFeedback: null }
};

const user = { id: "user-id", name: "Uma", username: "uma", role: "USER" as const };
const technician = { id: "tech-id", name: "Tara", username: "tara", role: "TECHNICIAN" as const };

describe("AiTicketAnalysis", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows validated suggestions and records user feedback", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation((url: string, init?: RequestInit) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              init?.method === "POST"
                ? { ...analysis, feedback: { ...analysis.feedback, userFeedback: true } }
                : analysis
            ),
            { status: 200 }
          )
        )
      );
    vi.stubGlobal("fetch", fetchMock);
    render(<AiTicketAnalysis ticketId="ticket-id" currentUser={user} />);

    expect(
      await screen.findByText("The laptop reports a power symptom and does not start.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByRole("button", { name: "Yes" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/tickets/ticket-id/ai-analysis/feedback",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("allows technicians to submit feedback and shows feedback totals", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation((url: string, init?: RequestInit) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              init?.method === "POST"
                ? { ...analysis, feedback: { ...analysis.feedback, userFeedback: false } }
                : analysis
            ),
            { status: 200 }
          )
        )
      );
    vi.stubGlobal("fetch", fetchMock);
    render(<AiTicketAnalysis ticketId="ticket-id" currentUser={technician} />);

    expect(await screen.findByText(/User feedback: 1 found it helpful/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Not yet" }));
    expect(await screen.findByRole("button", { name: "Not yet" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/tickets/ticket-id/ai-analysis/feedback",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("keeps a clear unavailable state when analysis cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unavailable")));
    render(<AiTicketAnalysis ticketId="ticket-id" />);
    expect(
      await screen.findByRole("heading", { name: "Suggestions unavailable" })
    ).toBeInTheDocument();
  });

  it("hides feedback controls from unauthenticated viewers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify(analysis), { status: 200 }))
    );
    render(<AiTicketAnalysis ticketId="ticket-id" />);

    expect(await screen.findByText(analysis.analysis.summary)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Yes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Not yet" })).not.toBeInTheDocument();
  });
});
