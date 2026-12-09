import type { AiAnalysisContent } from "./ai-provider.js";

export type AiAnalysisStatus = "AVAILABLE" | "UNAVAILABLE";

export interface AiAnalysisRecord {
  ticketId: string;
  status: AiAnalysisStatus;
  content: AiAnalysisContent | null;
  generatedAt: Date;
}

export interface AiFeedbackSummary {
  helpfulCount: number;
  notHelpfulCount: number;
  userFeedback: boolean | null;
}

export interface AiAnalysisRepository {
  findByTicketId(
    ticketId: string,
    userId?: string
  ): Promise<{ analysis: AiAnalysisRecord | null; feedback: AiFeedbackSummary }>;
  save(ticketId: string, content: AiAnalysisContent | null): Promise<void>;
  setFeedback(ticketId: string, userId: string, helped: boolean): Promise<AiFeedbackSummary>;
}
