import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import type { AiAnalysisContent } from "../ai/ai-provider.js";
import type {
  AiAnalysisRecord,
  AiAnalysisRepository,
  AiFeedbackSummary
} from "../ai/ai-analysis-repository.js";
import { ticketAiAnalyses, ticketAiFeedback } from "./schema.js";

export class PostgresAiAnalysisRepository implements AiAnalysisRepository {
  constructor(private readonly database: NodePgDatabase) {}

  async findByTicketId(
    ticketId: string,
    userId?: string
  ): Promise<{ analysis: AiAnalysisRecord | null; feedback: AiFeedbackSummary }> {
    const [analysis] = await this.database
      .select()
      .from(ticketAiAnalyses)
      .where(eq(ticketAiAnalyses.ticketId, ticketId))
      .limit(1);
    const [feedback] = await this.database
      .select({
        helpfulCount: sql<number>`count(*) filter (where ${ticketAiFeedback.helped} = true)`,
        notHelpfulCount: sql<number>`count(*) filter (where ${ticketAiFeedback.helped} = false)`,
        userFeedback: userId
          ? sql<
              boolean | null
            >`bool_or(${ticketAiFeedback.helped}) filter (where ${ticketAiFeedback.userId} = ${userId})`
          : sql<boolean | null>`null`
      })
      .from(ticketAiFeedback)
      .where(eq(ticketAiFeedback.ticketId, ticketId));

    return {
      analysis: analysis ? toAnalysisRecord(analysis) : null,
      feedback: {
        helpfulCount: Number(feedback?.helpfulCount ?? 0),
        notHelpfulCount: Number(feedback?.notHelpfulCount ?? 0),
        userFeedback: feedback?.userFeedback ?? null
      }
    };
  }

  async save(ticketId: string, content: AiAnalysisContent | null): Promise<void> {
    await this.database
      .insert(ticketAiAnalyses)
      .values({
        ticketId,
        status: content ? "AVAILABLE" : "UNAVAILABLE",
        summary: content?.summary,
        category: content?.category,
        possibleCauses: content?.possibleCauses,
        troubleshootingSteps: content?.troubleshootingSteps,
        possibleSolutions: content?.possibleSolutions,
        technicianAssistanceReason: content?.technicianAssistanceReason
      })
      .onConflictDoUpdate({
        target: ticketAiAnalyses.ticketId,
        set: {
          status: content ? "AVAILABLE" : "UNAVAILABLE",
          summary: content?.summary ?? null,
          category: content?.category ?? null,
          possibleCauses: content?.possibleCauses ?? null,
          troubleshootingSteps: content?.troubleshootingSteps ?? null,
          possibleSolutions: content?.possibleSolutions ?? null,
          technicianAssistanceReason: content?.technicianAssistanceReason ?? null,
          generatedAt: new Date()
        }
      });
  }

  async setFeedback(ticketId: string, userId: string, helped: boolean): Promise<AiFeedbackSummary> {
    await this.database
      .insert(ticketAiFeedback)
      .values({ ticketId, userId, helped })
      .onConflictDoUpdate({
        target: [ticketAiFeedback.ticketId, ticketAiFeedback.userId],
        set: { helped, updatedAt: new Date() }
      });
    return (await this.findByTicketId(ticketId, userId)).feedback;
  }
}

function toAnalysisRecord(row: typeof ticketAiAnalyses.$inferSelect): AiAnalysisRecord {
  const content =
    row.status === "AVAILABLE" &&
    row.summary &&
    row.category &&
    row.possibleCauses &&
    row.troubleshootingSteps &&
    row.possibleSolutions &&
    row.technicianAssistanceReason
      ? {
          summary: row.summary,
          category: row.category,
          possibleCauses: row.possibleCauses,
          troubleshootingSteps: row.troubleshootingSteps,
          possibleSolutions: row.possibleSolutions,
          technicianAssistanceReason: row.technicianAssistanceReason
        }
      : null;
  return { ticketId: row.ticketId, status: row.status, content, generatedAt: row.generatedAt };
}
