import type { TicketPriority, TicketStatus } from "../tickets/ticket-contract.js";
import type { PublicProfile } from "../profiles/profile-contract.js";

export interface TicketUpdateSummaryRecord {
  ticketId: string;
  title: string;
  status: TicketStatus;
  priority: TicketPriority;
  latestActivityAt: Date;
  newSolutionCount: number;
  newCommentCount: number;
  hasStatusChange: boolean;
  createdByName?: string | null;
  createdByProfile?: PublicProfile | null;
}

export interface TicketUpdateDetailsRecord {
  ticketId: string;
  solutions: Array<{
    id: string;
    body: string;
    createdByName: string | null;
    createdByProfile?: PublicProfile | null;
    createdAt: Date;
  }>;
  statusChange: {
    previousStatus: TicketStatus;
    newStatus: TicketStatus;
    createdAt: Date;
  } | null;
  newCommentCount: number;
  seenThrough: Date | null;
}

export interface TicketUpdateRepository {
  listActive(
    userId: string,
    options: { limit: number; cursor?: string }
  ): Promise<{ updates: TicketUpdateSummaryRecord[]; nextCursor: string | null }>;
  getDetails(userId: string, ticketId: string): Promise<TicketUpdateDetailsRecord | null>;
  markRead(userId: string, ticketId: string, seenThrough: Date): Promise<boolean>;
}

export class InvalidTicketUpdateCursorError extends Error {}

export const unavailableTicketUpdateRepository: TicketUpdateRepository = {
  listActive: async () => {
    throw new Error("Ticket update repository is unavailable");
  },
  getDetails: async () => {
    throw new Error("Ticket update repository is unavailable");
  },
  markRead: async () => {
    throw new Error("Ticket update repository is unavailable");
  }
};
