import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createDatabase } from "./client.js";
import { PostgresAiAnalysisRepository } from "./postgres-ai-analysis-repository.js";
import { ticketAiAnalyses, ticketAiFeedback, tickets, users } from "./schema.js";
import { PostgresTicketRepository } from "./postgres-ticket-repository.js";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for PostgreSQL integration tests");
}

const { database, close } = createDatabase(databaseUrl);
const analysisRepository = new PostgresAiAnalysisRepository(database);
const ticketRepository = new PostgresTicketRepository(database);

const content = {
  summary: "The laptop does not start.",
  category: "Startup issue",
  possibleCauses: ["Power delivery problem"],
  troubleshootingSteps: ["Try a known-good charger"],
  possibleSolutions: ["Ask IT to inspect the power path"],
  technicianAssistanceReason: "Escalate if it stays unresponsive."
};

describe("PostgresAiAnalysisRepository", () => {
  beforeEach(async () => {
    await database.delete(ticketAiFeedback);
    await database.delete(ticketAiAnalyses);
    await database.delete(tickets);
    await database.delete(users);
  });

  afterAll(close);

  it("persists analysis and aggregates feedback while upserting a user's vote", async () => {
    const [user, otherUser] = await database
      .insert(users)
      .values([
        { name: "Ticket owner", username: "ai-owner", passwordHash: "not-used", role: "USER" },
        { name: "Other user", username: "ai-other", passwordHash: "not-used", role: "USER" }
      ])
      .returning();
    const ticket = await ticketRepository.create(
      {
        title: "Laptop will not start",
        description: "The power light flashes once.",
        setup: "Laptop"
      },
      user
    );

    await analysisRepository.save(ticket.id, content);
    await analysisRepository.setFeedback(ticket.id, user!.id, true);
    await analysisRepository.setFeedback(ticket.id, user!.id, false);
    const feedback = await analysisRepository.setFeedback(ticket.id, otherUser!.id, true);
    const result = await analysisRepository.findByTicketId(ticket.id, user!.id);

    expect(result.analysis).toMatchObject({ ticketId: ticket.id, status: "AVAILABLE", content });
    expect(feedback).toEqual({ helpfulCount: 1, notHelpfulCount: 1, userFeedback: true });
    expect(result.feedback).toEqual({ helpfulCount: 1, notHelpfulCount: 1, userFeedback: false });
  });
});
